import { createStore } from "./store.js";

/* ---------- small helpers ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
const app = $("#app");

// Build DOM safely: text always goes in via textContent, never as HTML.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "text") el.textContent = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const wishOn = (p) => p?.wishlists !== false;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN = 6;
const MAX_MEMBERS = 50;
const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(CODE_LEN)), (n) => CODE_CHARS[n % CODE_CHARS.length]).join("");
const cleanCode = (s) => (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LEN);
const clip = (s, n) => (s || "").trim().replace(/\s+/g, (m) => (m.includes("\n") ? "\n" : " ")).slice(0, n);

function toast(msg, kind = "") {
  const t = h("div", { class: `toast ${kind}`, role: "status", text: msg });
  $("#toasts").append(t);
  setTimeout(() => t.classList.add("out"), 2600);
  setTimeout(() => t.remove(), 3000);
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    const ta = h("textarea", { class: "sr-only" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand?.("copy");
    ta.remove();
    toast(ok ? okMsg : "Couldn't copy. Select it and copy by hand.", ok ? "" : "warn");
  }
}

function friendlyError(e) {
  const code = e?.code || "";
  if (code.includes("permission-denied")) return "That action isn't allowed. It may be locked after the draw, or only the host can do it.";
  if (code.includes("unavailable")) return "Can't reach the server. Check your internet and try again.";
  return e?.message || "Something went wrong. Try again.";
}

/* ---------- encryption ----------
   Each person gets their own key pair when they join. The private half
   never leaves their phone (except in their personal backup link).
   When the host draws, each match is locked with that giver's public key,
   so only the giver can open it. Not even the database owner can read it. */

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const EC = { name: "ECDH", namedCurve: "P-256" };

async function makeKeys() {
  const kp = await crypto.subtle.generateKey(EC, true, ["deriveKey"]);
  const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
  return {
    pub: { kty: "EC", crv: "P-256", x: priv.x, y: priv.y },
    priv: { d: priv.d, x: priv.x, y: priv.y },
  };
}
const importPub = (k) => crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: k.x, y: k.y, ext: true }, EC, false, []);
const importPriv = (k) => crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: k.d, x: k.x, y: k.y, ext: true }, EC, false, ["deriveKey"]);
const aes = (priv, pub, use) => crypto.subtle.deriveKey({ name: "ECDH", public: pub }, priv, { name: "AES-GCM", length: 256 }, false, [use]);

async function lockFor(pubJwk, obj) {
  const eph = await crypto.subtle.generateKey(EC, true, ["deriveKey"]);
  const key = await aes(eph.privateKey, await importPub(pubJwk), "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  const epk = await crypto.subtle.exportKey("jwk", eph.publicKey);
  return { ex: epk.x, ey: epk.y, iv: b64u(iv), ct: b64u(ct) };
}
async function unlock(privJwk, box) {
  const key = await aes(await importPriv(privJwk), await importPub({ x: box.ex, y: box.ey }), "decrypt");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(box.iv) }, key, unb64u(box.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

/* ---------- this device's saved spots ---------- */

const profile = new URLSearchParams(location.search).get("profile") || "";
const SPOTS_KEY = "santa-spots" + profile;
function loadSpots() {
  try { return JSON.parse(localStorage.getItem(SPOTS_KEY)) || {}; } catch { return {}; }
}
function saveSpot(code, spot) {
  const all = loadSpots();
  all[code] = { ...all[code], ...spot };
  try { localStorage.setItem(SPOTS_KEY, JSON.stringify(all)); } catch {}
}
function dropSpot(code) {
  const all = loadSpots();
  delete all[code];
  try { localStorage.setItem(SPOTS_KEY, JSON.stringify(all)); } catch {}
}

const baseUrl = () => location.origin + location.pathname + location.search;
const inviteLink = (code) => `${baseUrl()}#join-${code}`;
function backupLink(code, spot) {
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ c: code, m: spot.memberId, k: spot.priv, n: spot.partyName || "" })));
  return `${baseUrl()}#restore-${payload}`;
}

/* ---------- the draw ---------- */

// Random assignment where nobody gets themselves or anyone they're excluded from.
function drawPairs(ids, exclusions) {
  const blocked = new Set();
  for (const pair of exclusions) {
    const [a, b] = pair.split("|");
    blocked.add(a + "|" + b);
    blocked.add(b + "|" + a);
  }
  const ok = (g, r) => g !== r && !blocked.has(g + "|" + r);
  for (let attempt = 0; attempt < 20000; attempt++) {
    const recv = ids.slice();
    for (let i = recv.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [recv[i], recv[j]] = [recv[j], recv[i]];
    }
    if (ids.every((g, i) => ok(g, recv[i]))) {
      return Object.fromEntries(ids.map((g, i) => [g, recv[i]]));
    }
  }
  return null;
}

/* ---------- state + routing ---------- */

let store;
let live = { code: null, party: undefined, members: [], unsubs: [], reveal: null, organizer: null };

function stopLive() {
  live.unsubs.forEach((u) => u());
  live = { code: null, party: undefined, members: [], unsubs: [], reveal: null, organizer: null };
}

function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

async function route() {
  const hash = location.hash.slice(1);
  if (hash.startsWith("restore-")) return restoreFrom(hash.slice(8));
  if (hash.startsWith("party-")) return openParty(cleanCode(hash.slice(6)));
  stopLive();
  if (hash === "create") return showCreate();
  if (hash.startsWith("join")) return showJoin(cleanCode(hash.slice(5)));
  showHome();
}

function frame(...kids) {
  app.replaceChildren(...kids.flat().filter(Boolean));
  window.scrollTo(0, 0);
}

/* ---------- home ---------- */

function showHome() {
  const spots = Object.entries(loadSpots());
  frame(
    h("section", { class: "hero" },
      h("p", { class: "eyebrow", text: "Gift exchange, no hat required" }),
      h("h1", {}, "Draw names from ", h("span", { class: "accent", text: "anywhere." })),
      h("p", { class: "lede", text: "Start a party, send friends the code, and draw when everyone's in. Each person only ever sees who they got." }),
      h("div", { class: "cta-row" },
        h("button", { class: "btn primary big", onclick: () => go("#create") }, "Start a party"),
        h("button", { class: "btn ghost big", onclick: () => go("#join") }, "Join with a code")
      )
    ),
    spots.length
      ? h("section", { class: "panel" },
          h("h2", { text: "Your parties on this device" }),
          h("ul", { class: "spot-list" },
            spots.map(([code, s]) =>
              h("li", {},
                h("button", { class: "spot", onclick: () => go("#party-" + code) },
                  h("span", { class: "spot-name", text: s.partyName || "Party" }),
                  h("span", { class: "code-chip small", text: code }),
                  h("span", { class: "spot-role", text: s.role === "organizer" ? "Organizing" : "Playing" })
                )
              )
            )
          )
        )
      : null,
    h("section", { class: "how" },
      h("h2", { text: "How it works" }),
      h("ol", { class: "steps" },
        h("li", {}, h("strong", { text: "Host starts a party. " }), "Pick whether you're playing too or just organizing."),
        h("li", {}, h("strong", { text: "Everyone joins. " }), "Type the code on your own phone, whenever you like. Add a wishlist."),
        h("li", {}, h("strong", { text: "Host draws. " }), "Nobody gets themselves. You can also keep couples from drawing each other."),
        h("li", {}, h("strong", { text: "Open it any time. " }), "Come back later on the same phone and tap to see who you got.")
      )
    )
  );
}

/* ---------- create ---------- */

function showCreate() {
  let plays = true;
  const nameIn = h("input", { id: "c-name", maxlength: 40, autocomplete: "given-name", placeholder: "e.g. Kevin" });
  const partyIn = h("input", { id: "c-party", maxlength: 60, placeholder: "e.g. Friends Secret Santa 2026", value: "Secret Santa " + new Date().getFullYear() });
  const budgetIn = h("input", { id: "c-budget", maxlength: 30, placeholder: "e.g. $20" });
  const dateIn = h("input", { id: "c-date", maxlength: 30, placeholder: "e.g. Dec 20 at lunch" });
  const seesIn = h("input", { id: "c-sees", type: "checkbox" });
  const wishesIn = h("input", { id: "c-wishes", type: "checkbox", checked: true });
  const err = h("p", { class: "error", role: "alert" });

  const nameRow = h("label", { class: "field" }, h("span", { text: "Your name (what friends will see)" }), nameIn);
  const seesRow = h("label", { class: "check", hidden: true }, seesIn, h("span", { text: "Let me see the full list of who got who after the draw" }));

  const choice = (val, title, sub) =>
    h("button", {
      type: "button", class: "choice", "aria-pressed": String(plays === val),
      onclick: (e) => {
        plays = val;
        document.querySelectorAll(".choice").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
        nameRow.hidden = !plays;
        seesRow.hidden = plays;
      },
    }, h("strong", { text: title }), h("span", { text: sub }));

  const submit = h("button", { class: "btn primary big", type: "submit" }, "Create party");

  frame(
    h("button", { class: "back", onclick: () => go("") }, "← Back"),
    h("form", {
      class: "panel form",
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        const name = clip(nameIn.value, 40);
        const partyName = clip(partyIn.value, 60) || "Secret Santa";
        if (plays && !name) { err.textContent = "Add your name so friends know who you are."; return nameIn.focus(); }
        submit.disabled = true; submit.textContent = "Creating…";
        try {
          const hostKeys = await makeKeys();
          let code;
          for (let i = 0; i < 6; i++) {
            const c = randomCode();
            if (!(await store.getParty(c))) { code = c; break; }
          }
          if (!code) throw new Error("Couldn't find a free code. Try again.");
          await store.createParty(code, {
            name: partyName, budget: clip(budgetIn.value, 30), date: clip(dateIn.value, 30),
            hostPlays: plays, hostSees: !plays && seesIn.checked, wishlists: wishesIn.checked,
            hostUid: store.uid, hostPub: hostKeys.pub, status: "open",
            createdAt: Date.now(), drawnAt: null, exclusions: [], drawCount: 0,
          });
          saveSpot(code, { partyName, hostPriv: hostKeys.priv, role: plays ? "player" : "organizer" });
          if (plays) await joinAs(code, name, "", hostKeys);
          go("#party-" + code);
        } catch (e2) {
          err.textContent = friendlyError(e2);
          submit.disabled = false; submit.textContent = "Create party";
        }
      },
    },
      h("h1", { class: "form-title", text: "Start a party" }),
      h("fieldset", { class: "choices" },
        h("legend", { text: "Are you in the gift exchange?" }),
        choice(true, "I'm playing too", "You'll get a name like everyone else. You won't see anyone else's match."),
        choice(false, "I'm just organizing", "You run the party and the draw, but don't get a name.")
      ),
      nameRow,
      seesRow,
      h("label", { class: "field" }, h("span", { text: "Party name" }), partyIn),
      h("div", { class: "two" },
        h("label", { class: "field" }, h("span", { text: "Spending limit (optional)" }), budgetIn),
        h("label", { class: "field" }, h("span", { text: "When you swap (optional)" }), dateIn)
      ),
      h("label", { class: "check" }, wishesIn, h("span", {}, h("strong", { text: "Allow wishlists. " }), h("span", { class: "hint", text: "Turn off if you want gifts to be a total surprise. You can change this later." }))),
      err,
      submit
    )
  );
  nameIn.focus();
}

/* ---------- join ---------- */

async function joinAs(code, name, wishlist, keys) {
  keys = keys || (await makeKeys());
  const party = await store.getParty(code);
  if (!party) throw new Error("No party with that code. Check it and try again.");
  if (party.status !== "open") throw new Error("This party already drew names, so it's closed to new people.");
  await store.setMember(code, store.uid, { name, wishlist, pub: keys.pub, joinedAt: Date.now() });
  saveSpot(code, { memberId: store.uid, priv: keys.priv, partyName: party.name, role: loadSpots()[code]?.role || "player" });
}

function showJoin(prefill = "") {
  const codeIn = h("input", { id: "j-code", class: "code-input", maxlength: CODE_LEN, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "ABC234", value: prefill });
  const nameIn = h("input", { id: "j-name", maxlength: 40, autocomplete: "given-name", placeholder: "e.g. Maya" });
  const wishRow = () => $("#j-wish-row");
  const wishIn = h("textarea", { id: "j-wish", maxlength: 600, rows: 3, placeholder: "Gift ideas, sizes, favorite snacks, things to avoid…" });
  const err = h("p", { class: "error", role: "alert" });
  const partyLine = h("p", { class: "party-line" });
  const submit = h("button", { class: "btn primary big", type: "submit" }, "Join party");

  let lookTimer;
  const lookUp = () => {
    clearTimeout(lookTimer);
    codeIn.value = cleanCode(codeIn.value);
    partyLine.textContent = "";
    if (codeIn.value.length !== CODE_LEN) return;
    lookTimer = setTimeout(async () => {
      try {
        const p = await store.getParty(codeIn.value);
        partyLine.textContent = p ? `Joining “${p.name}”` + (p.status !== "open" ? " (names already drawn)" : "") : "No party with that code yet.";
        if (wishRow()) wishRow().hidden = p ? !wishOn(p) : false;
      } catch {}
    }, 250);
  };
  codeIn.addEventListener("input", lookUp);

  frame(
    h("button", { class: "back", onclick: () => go("") }, "← Back"),
    h("form", {
      class: "panel form",
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        const code = cleanCode(codeIn.value);
        const name = clip(nameIn.value, 40);
        if (code.length !== CODE_LEN) { err.textContent = `Party codes are ${CODE_LEN} characters.`; return codeIn.focus(); }
        if (!name) { err.textContent = "Add your name."; return nameIn.focus(); }
        if (loadSpots()[code]?.memberId) return go("#party-" + code);
        submit.disabled = true; submit.textContent = "Joining…";
        try {
          const members = await new Promise((res, rej) => {
            const u = store.watchMembers(code, (m) => { setTimeout(() => u()); res(m); }, rej);
          });
          if (members.length >= MAX_MEMBERS) throw new Error("This party is full.");
          if (members.some((m) => m.name.toLowerCase() === name.toLowerCase()))
            throw new Error(`Someone named ${name} is already in. Add a last initial so people can tell you apart.`);
          const p = await store.getParty(code);
          await joinAs(code, name, wishOn(p) ? clip(wishIn.value, 600) : "");
          go("#party-" + code);
        } catch (e2) {
          err.textContent = friendlyError(e2);
          submit.disabled = false; submit.textContent = "Join party";
        }
      },
    },
      h("h1", { class: "form-title", text: "Join a party" }),
      h("label", { class: "field" }, h("span", { text: "Party code" }), codeIn),
      partyLine,
      h("label", { class: "field" }, h("span", { text: "Your name" }), nameIn),
      h("label", { class: "field", id: "j-wish-row" }, h("span", { text: "Your wishlist (optional, you can change it later)" }), wishIn),
      err,
      submit
    )
  );
  (prefill ? nameIn : codeIn).focus();
  if (prefill) lookUp();
}

/* ---------- restore from personal link ---------- */

function restoreFrom(payload) {
  try {
    const { c, m, k, n } = JSON.parse(new TextDecoder().decode(unb64u(payload)));
    const code = cleanCode(c);
    if (code.length !== CODE_LEN || !m || !k?.d) throw new Error();
    saveSpot(code, { memberId: m, priv: k, partyName: n || "", role: "player", restored: m !== store.uid });
    history.replaceState(null, "", "#party-" + code);
    route();
  } catch {
    frame(h("section", { class: "panel" }, h("h1", { text: "That link didn't work" }), h("p", { text: "It may have been cut off when it was copied. Try copying the whole link again." }), h("button", { class: "btn", onclick: () => go("") }, "Go home")));
  }
}

/* ---------- party room ---------- */

function openParty(code) {
  if (live.code !== code) {
    stopLive();
    live.code = code;
    frame(h("p", { class: "loading", text: "Opening party…" }));
    const slow = setTimeout(() => {
      if (live.party === undefined) toast("Still connecting… check your internet.", "warn");
    }, 10000);
    live.unsubs.push(store.watchParty(code, (p) => { clearTimeout(slow); live.party = p; renderParty(); }, (e) => toast(friendlyError(e), "warn")));
    live.unsubs.push(store.watchMembers(code, (m) => { live.members = m; renderParty(); }, (e) => toast(friendlyError(e), "warn")));
  } else renderParty();
}

let lastShape = "";
function renderParty() {
  const { code, party, members } = live;
  if (party === undefined) return;
  if (party === null) {
    lastShape = "";
    return frame(h("section", { class: "panel" }, h("h1", { text: "Party not found" }), h("p", { text: `There's no party with the code ${code}.` }), h("button", { class: "btn", onclick: () => go("") }, "Go home")));
  }

  const spot = loadSpots()[code] || {};
  const isHost = party.hostUid === store.uid;
  const me = members.find((m) => m.id === spot.memberId);
  const canEditMe = me && me.id === store.uid;
  if (spot.partyName !== party.name && (spot.memberId || isHost)) saveSpot(code, { partyName: party.name });

  // Keep the wishlist box (and whatever you're typing) when the list updates live.
  const wishBox = $("#my-wish");
  const keepWish = wishBox && document.activeElement === wishBox ? wishBox.value : null;
  const scroll = window.scrollY;

  const sorted = members.slice().sort((a, b) => a.joinedAt - b.joinedAt);
  const isDrawn = party.status === "drawn";

  const header = h("header", { class: "room-head" },
    h("button", { class: "back", onclick: () => go("") }, "← All parties"),
    h("div", { class: "room-title" },
      h("h1", { text: party.name }),
      h("span", { class: `pill ${isDrawn ? "pill-drawn" : "pill-open"}`, text: isDrawn ? "Names drawn" : "Open to join" })
    ),
    h("dl", { class: "meta" },
      party.budget ? [h("dt", { text: "Limit" }), h("dd", { text: party.budget })] : null,
      party.date ? [h("dt", { text: "Swap" }), h("dd", { text: party.date })] : null,
      h("dt", { text: "People" }), h("dd", { text: String(members.length) })
    ),
    h("div", { class: "invite" },
      h("div", {},
        h("span", { class: "invite-label", text: "Party code" }),
        h("span", { class: "code-chip", text: code })
      ),
      !isDrawn ? h("button", { class: "btn small", onclick: () => copyText(inviteLink(code), "Invite link copied") }, "Copy invite link") : null
    )
  );

  const sections = [header];

  // Your result / your status
  if (me) {
    if (isDrawn) sections.push(revealCard(code, spot, party));
    else sections.push(h("section", { class: "panel waiting" },
      h("div", { class: "wait-gift", "aria-hidden": "true" }, giftSvg()),
      h("div", {},
        h("h2", { text: `You're in, ${me.name}.` }),
        h("p", { text: isHost ? "Draw names when everyone has joined. People can join from their own phones any time before then." : "Waiting for the host to draw names. You can close this. Come back any time and your result will be here." })
      )
    ));
  } else if (spot.memberId && !me) {
    sections.push(h("section", { class: "panel" },
      h("h2", { text: "You're not in this party anymore" }),
      h("p", { text: "The host may have removed you, or you left." }),
      !isDrawn ? h("button", { class: "btn", onclick: () => { dropSpot(code); go("#join-" + code); } }, "Join again") : null
    ));
  } else if (!isHost) {
    sections.push(h("section", { class: "panel" },
      h("h2", { text: isDrawn ? "Names have been drawn" : "You haven't joined yet" }),
      h("p", { text: isDrawn ? "This party is closed. If you're in it, open your personal link from the phone you joined on." : "Add your name to get in on the draw." }),
      !isDrawn ? h("button", { class: "btn primary", onclick: () => go("#join-" + code) }, "Join this party") : null
    ));
  }

  // Wishlist editor
  if (canEditMe && wishOn(party)) {
    const ta = h("textarea", { id: "my-wish", maxlength: 600, rows: 3, placeholder: "Gift ideas, sizes, favorite snacks, things to avoid…" });
    ta.value = keepWish ?? me.wishlist ?? "";
    const save = h("button", { class: "btn small", type: "submit" }, "Save wishlist");
    sections.push(h("form", {
      class: "panel",
      onsubmit: async (e) => {
        e.preventDefault();
        save.disabled = true;
        try {
          await store.updateMember(code, me.id, { wishlist: clip(ta.value, 600) });
          toast("Wishlist saved");
          ta.blur();
        } catch (e2) { toast(friendlyError(e2), "warn"); }
        save.disabled = false;
      },
    },
      h("h2", { text: "Your wishlist" }),
      h("p", { class: "hint", text: "Whoever draws you sees this. Update it any time, even after the draw." }),
      ta, h("div", { class: "row-end" }, save)
    ));
  }

  // Host controls
  if (isHost) sections.push(hostPanel(code, party, sorted));

  // People list
  sections.push(h("section", { class: "panel" },
    h("h2", { text: `Who's in (${members.length})` }),
    sorted.length === 0 ? h("p", { class: "hint", text: "Nobody yet. Send the code to your friends." }) : null,
    h("ul", { class: "people" },
      sorted.map((m) => h("li", {},
        h("span", { class: "avatar", "aria-hidden": "true", text: (m.name || "?").slice(0, 1).toUpperCase() }),
        h("span", { class: "who" },
          h("span", { class: "who-name", text: m.name }),
          h("span", { class: "tags" },
            m.id === party.hostUid ? h("span", { class: "tag", text: "Host" }) : null,
            m.id === spot.memberId ? h("span", { class: "tag tag-you", text: "You" }) : null,
            wishOn(party) ? h("span", { class: "tag tag-quiet", text: m.wishlist ? "Has wishlist" : "No wishlist yet" }) : null
          )
        ),
        isHost && !isDrawn && m.id !== store.uid ? removeButton(code, m) : null
      ))
    )
  ));

  // Personal backup link + leave
  if (spot.memberId && me) {
    sections.push(h("section", { class: "panel subtle" },
      h("h2", { text: "Opening this on another phone?" }),
      h("p", { class: "hint", text: "Your result is locked so only this phone can open it. Save your personal link (text it to yourself) to open it somewhere else. Don't share it: anyone with it can see who you got." }),
      h("div", { class: "row-start" },
        h("button", { class: "btn small", onclick: () => copyText(backupLink(code, spot), "Personal link copied. Keep it private.") }, "Copy my personal link"),
        !isDrawn && canEditMe && !isHost ? leaveButton(code, me) : null
      )
    ));
  }

  sections.push(h("p", { class: "foot", text: store.mode === "demo" ? "Demo mode: this party only exists in this browser." : "" }));

  frame(...sections);
  if (keepWish != null) { const t = $("#my-wish"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  const shape = code + party.status + members.length;
  if (shape === lastShape) window.scrollTo(0, scroll);
  lastShape = shape;
}

function confirmButton(label, confirmLabel, cls, action) {
  const btn = h("button", { class: `btn small ${cls}` }, label);
  let armed = false, t;
  btn.addEventListener("click", async () => {
    if (!armed) {
      armed = true; btn.textContent = confirmLabel; btn.classList.add("armed");
      t = setTimeout(() => { armed = false; btn.textContent = label; btn.classList.remove("armed"); }, 4000);
      return;
    }
    clearTimeout(t);
    btn.disabled = true;
    try { await action(); } catch (e) { toast(friendlyError(e), "warn"); btn.disabled = false; }
  });
  return btn;
}

const removeButton = (code, m) => confirmButton("Remove", `Remove ${m.name}?`, "danger-ghost", async () => {
  await store.deleteMember(code, m.id);
  const p = live.party;
  const ex = (p.exclusions || []).filter((pair) => !pair.split("|").includes(m.id));
  if (ex.length !== (p.exclusions || []).length) await store.updateParty(code, { exclusions: ex });
  toast(`${m.name} removed`);
});

const leaveButton = (code, me) => confirmButton("Leave party", "Tap again to leave", "danger-ghost", async () => {
  await store.deleteMember(code, me.id);
  dropSpot(code);
  go("");
});

/* ---------- host panel ---------- */

function hostPanel(code, party, members) {
  const isDrawn = party.status === "drawn";
  const names = Object.fromEntries(members.map((m) => [m.id, m.name]));
  const panel = h("section", { class: "panel host" },
    h("div", { class: "host-head" },
      h("h2", { text: "Host controls" }),
      h("span", { class: "tag", text: party.hostPlays ? "You're playing" : "You're organizing" })
    )
  );

  if (!isDrawn) {
    const enough = members.length >= 3;
    const drawBtn = h("button", { class: "btn primary big", disabled: !enough }, "Draw names");
    drawBtn.addEventListener("click", () => runDraw(code, party, members, drawBtn));
    panel.append(
      h("p", { class: "hint", text: enough
        ? `Ready when you are. Once you draw, the party locks and ${members.length} people each get a name.`
        : `You need at least 3 people to draw. ${members.length} so far.` }),
      drawBtn,
      exclusionEditor(code, party, members, names),
      settingsEditor(code, party)
    );
  } else {
    panel.append(
      h("p", { class: "hint", text: `Names drawn${party.drawnAt ? " " + new Date(party.drawnAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}. Everyone can open the app to see who they got.` }),
      h("div", { class: "row-start" },
        confirmButton("Undo draw and reopen", "Tap again: everyone's match is erased", "danger-ghost", async () => {
          await store.replaceMatches(code, {});
          await store.updateParty(code, { status: "open", drawnAt: null });
          live.organizer = null;
          toast("Draw undone. The party is open again.");
        })
      )
    );
    if (!party.hostPlays && party.hostSees) panel.append(organizerList(code, party, names));
  }
  return panel;
}

async function runDraw(code, party, members, btn) {
  btn.disabled = true; btn.textContent = "Drawing…";
  try {
    const ids = members.map((m) => m.id);
    const pairs = drawPairs(ids, party.exclusions || []);
    if (!pairs) throw new Error("There's no way to draw with these rules. Remove a “won't draw each other” pair and try again.");
    const byId = Object.fromEntries(members.map((m) => [m.id, m]));
    const matches = {};
    for (const [giver, recv] of Object.entries(pairs)) {
      const doc = { box: await lockFor(byId[giver].pub, { to: recv }) };
      if (!party.hostPlays && party.hostSees) doc.hostBox = await lockFor(party.hostPub, { from: giver, to: recv });
      matches[giver] = doc;
    }
    await store.replaceMatches(code, matches);
    await store.updateParty(code, { status: "drawn", drawnAt: Date.now(), drawCount: (party.drawCount || 0) + 1 });
    toast("Names drawn!");
  } catch (e) {
    toast(friendlyError(e), "warn");
    btn.disabled = false; btn.textContent = "Draw names";
  }
}

function exclusionEditor(code, party, members, names) {
  const ex = (party.exclusions || []).filter((p) => p.split("|").every((id) => names[id]));
  const opts = () => [h("option", { value: "", text: "Pick someone" }), ...members.map((m) => h("option", { value: m.id, text: m.name }))];
  const a = h("select", { id: "ex-a", "aria-label": "First person" }, opts());
  const b = h("select", { id: "ex-b", "aria-label": "Second person" }, opts());
  return h("details", { class: "sub", open: ex.length > 0 || null },
    h("summary", { text: `Keep people apart${ex.length ? ` (${ex.length})` : ""}` }),
    h("p", { class: "hint", text: "For couples, siblings, or anyone who already swaps gifts. They won't draw each other." }),
    ex.length ? h("ul", { class: "pairs" }, ex.map((pair) => {
      const [x, y] = pair.split("|");
      return h("li", {}, h("span", { text: `${names[x]} ↔ ${names[y]}` }),
        h("button", { class: "btn tiny danger-ghost", "aria-label": `Remove rule for ${names[x]} and ${names[y]}`, onclick: async () => {
          try { await store.updateParty(code, { exclusions: ex.filter((p) => p !== pair) }); } catch (e) { toast(friendlyError(e), "warn"); }
        } }, "Remove"));
    })) : null,
    members.length >= 2 ? h("div", { class: "pair-add" }, a, h("span", { class: "amp", text: "won't draw" }), b,
      h("button", { class: "btn small", onclick: async () => {
        if (!a.value || !b.value || a.value === b.value) return toast("Pick two different people.", "warn");
        const pair = [a.value, b.value].sort().join("|");
        if (ex.includes(pair)) return toast("That pair is already kept apart.");
        try { await store.updateParty(code, { exclusions: [...ex, pair] }); } catch (e) { toast(friendlyError(e), "warn"); }
      } }, "Add")
    ) : null
  );
}

function settingsEditor(code, party) {
  const n = h("input", { id: "s-name", maxlength: 60, value: party.name });
  const b = h("input", { id: "s-budget", maxlength: 30, value: party.budget || "", placeholder: "e.g. $20" });
  const d = h("input", { id: "s-date", maxlength: 30, value: party.date || "", placeholder: "e.g. Dec 20" });
  const w = h("input", { id: "s-wishes", type: "checkbox", checked: wishOn(party) });
  return h("details", { class: "sub" },
    h("summary", { text: "Edit party details" }),
    h("form", { class: "form tight", onsubmit: async (e) => {
      e.preventDefault();
      try {
        await store.updateParty(code, { name: clip(n.value, 60) || party.name, budget: clip(b.value, 30), date: clip(d.value, 30), wishlists: w.checked });
        toast("Saved");
      } catch (e2) { toast(friendlyError(e2), "warn"); }
    } },
      h("label", { class: "field" }, h("span", { text: "Party name" }), n),
      h("div", { class: "two" },
        h("label", { class: "field" }, h("span", { text: "Spending limit" }), b),
        h("label", { class: "field" }, h("span", { text: "When you swap" }), d)
      ),
      h("label", { class: "check" }, w, h("span", {}, h("strong", { text: "Allow wishlists. " }), h("span", { class: "hint", text: "When off, nobody can add or see wishlists." }))),
      h("div", { class: "row-end" }, h("button", { class: "btn small", type: "submit" }, "Save details"))
    )
  );
}

function organizerList(code, party, names) {
  const box = h("details", { class: "sub" }, h("summary", { text: "See who got who (only you can see this)" }));
  const body = h("div", {}, h("p", { class: "hint", text: "Unlocking…" }));
  box.append(body);
  box.addEventListener("toggle", async () => {
    if (!box.open) return;
    const spot = loadSpots()[code];
    if (!spot?.hostPriv) { body.replaceChildren(h("p", { class: "hint", text: "Open this on the phone you created the party on." })); return; }
    try {
      if (!live.organizer || live.organizer.drawnAt !== party.drawnAt) {
        const all = await store.getAllMatches(code);
        const rows = [];
        for (const m of all) if (m.hostBox) rows.push(await unlock(spot.hostPriv, m.hostBox));
        live.organizer = { drawnAt: party.drawnAt, rows };
      }
      body.replaceChildren(h("ul", { class: "pairs" }, live.organizer.rows
        .sort((x, y) => (names[x.from] || "").localeCompare(names[y.from] || ""))
        .map((r) => h("li", {}, h("span", { text: `${names[r.from] || "Someone who left"} → ${names[r.to] || "Someone who left"}` })))));
    } catch {
      body.replaceChildren(h("p", { class: "hint", text: "Couldn't unlock the list on this device." }));
    }
  });
  return box;
}

/* ---------- reveal ---------- */

function giftSvg() {
  return h("span", { class: "gift-svg" }); // drawn in CSS
}

function revealCard(code, spot, party) {
  const card = h("section", { class: "panel reveal" });
  const st = live.reveal;
  const fresh = st && st.drawnAt === party.drawnAt;

  const showResult = (recvId) => {
    const r = live.members.find((m) => m.id === recvId);
    card.replaceChildren(
      h("p", { class: "eyebrow", text: "You're Secret Santa for" }),
      h("p", { class: "big-name", text: r ? r.name : "someone who left the party" }),
      r && wishOn(party) ? h("div", { class: "their-wish" },
        h("h3", { text: `${r.name}'s wishlist` }),
        r.wishlist ? h("p", { class: "wish-text", text: r.wishlist }) : h("p", { class: "hint", text: "Nothing yet. Check back later, it updates live." })
      ) : null,
      h("div", { class: "row-start" },
        h("button", { class: "btn small ghost", onclick: () => { live.reveal = { drawnAt: party.drawnAt, recvId, open: false }; renderParty(); } }, "Hide")
      ),
      party.budget ? h("p", { class: "hint", text: `Spending limit: ${party.budget}` }) : null
    );
  };

  if (fresh && st.open) { showResult(st.recvId); return card; }

  const wrap = h("button", { class: "wrapped", "aria-label": "Tap to see who you got" },
    h("span", { class: "box" }, h("span", { class: "lid" }), h("span", { class: "ribbon-v" }), h("span", { class: "ribbon-h" })),
    h("span", { class: "wrapped-text", text: "Tap to unwrap who you got" }),
    h("span", { class: "hint", text: "Make sure nobody's looking at your screen." })
  );
  wrap.addEventListener("click", async () => {
    if (!spot.priv) {
      card.replaceChildren(h("h2", { text: "Your key isn't on this phone" }), h("p", { class: "hint", text: "Open your personal link, or use the phone you joined on." }));
      return;
    }
    wrap.disabled = true;
    try {
      let recvId = fresh ? st.recvId : null;
      if (!recvId) {
        const m = await store.getMatch(code, spot.memberId);
        if (!m) throw new Error("No match found yet. If the host just drew, wait a second and try again.");
        recvId = (await unlock(spot.priv, m.box)).to;
      }
      wrap.classList.add("opening");
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => { live.reveal = { drawnAt: party.drawnAt, recvId, open: true }; showResult(recvId); }, reduce ? 0 : 900);
    } catch (e) {
      wrap.disabled = false;
      toast(e?.name === "OperationError" ? "This phone's key doesn't match. Open your personal link from the phone you joined on." : friendlyError(e), "warn");
    }
  });
  card.append(wrap);
  return card;
}

/* ---------- start ---------- */

(async function start() {
  try {
    store = await createStore();
  } catch (e) {
    const setupIssue = String(e?.code || "").includes("admin-restricted-operation") || String(e?.code || "").includes("operation-not-allowed");
    frame(h("section", { class: "panel" }, h("h1", { text: "Couldn't connect" }), h("p", { text: setupIssue
      ? "Anonymous sign-in is turned off for this site's Firebase project. The site owner needs to enable it in Firebase: Authentication > Sign-in method > Anonymous."
      : "The site couldn't reach its database. Check your internet and reload." })));
    console.error(e);
    return;
  }
  if (store.mode === "demo") $("#demo-banner").hidden = false;
  window.addEventListener("hashchange", route);
  route();
  startSnow();
})();

function startSnow() {
  const c = $("#snow");
  if (!c || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = c.getContext("2d");
  let w, hgt, flakes;
  const resize = () => {
    w = c.width = innerWidth * devicePixelRatio;
    hgt = c.height = innerHeight * devicePixelRatio;
    flakes = Array.from({ length: Math.min(70, Math.round(innerWidth / 18)) }, () => ({
      x: Math.random() * w, y: Math.random() * hgt, r: (Math.random() * 1.6 + 0.6) * devicePixelRatio,
      s: (Math.random() * 0.35 + 0.15) * devicePixelRatio, d: Math.random() * Math.PI * 2,
    }));
  };
  resize();
  addEventListener("resize", resize);
  const tick = () => {
    ctx.clearRect(0, 0, w, hgt);
    ctx.fillStyle = "rgba(238,243,239,0.55)";
    for (const f of flakes) {
      f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.3;
      if (f.y > hgt) { f.y = -4; f.x = Math.random() * w; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
    }
    if (!document.hidden) requestAnimationFrame(tick); else setTimeout(() => requestAnimationFrame(tick), 500);
  };
  tick();
}

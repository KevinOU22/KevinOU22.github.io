// Storage layer. Two interchangeable backends with the same API:
//  - Firebase Firestore (real, shared between everyone's phones)
//  - Demo store (localStorage in this browser only, synced across tabs)
//
// Data layout:
//   parties/{CODE}                 party settings + status
//   parties/{CODE}/members/{id}    one per person in the party
//   parties/{CODE}/matches/{id}    encrypted "who you got" for each giver

import { firebaseConfig } from "./firebase-config.js";

const FIREBASE_VERSION = "10.12.2";

export async function createStore() {
  if (firebaseConfig && firebaseConfig.projectId) {
    return createFirebaseStore(firebaseConfig);
  }
  return createDemoStore();
}

async function createFirebaseStore(config) {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const fs = await import(`${base}/firebase-firestore.js`);
  const authMod = await import(`${base}/firebase-auth.js`);
  // ?profile=name (for testing) gives a separate sign-in, like a different phone.
  const profile = new URLSearchParams(location.search).get("profile");
  const app = profile ? initializeApp(config, "p-" + profile.replace(/[^a-z0-9]/gi, "")) : initializeApp(config);
  const db = fs.getFirestore(app);
  // Anonymous sign-in: no emails or passwords, just a private random id per
  // device. The database rules use it to decide who may change what.
  const auth = authMod.getAuth(app);
  await authMod.setPersistence(auth, authMod.browserLocalPersistence);
  const cred = auth.currentUser
    ? { user: auth.currentUser }
    : await authMod.signInAnonymously(auth);
  const uid = cred.user.uid;

  const partyRef = (code) => fs.doc(db, "parties", code);
  const membersCol = (code) => fs.collection(db, "parties", code, "members");
  const matchesCol = (code) => fs.collection(db, "parties", code, "matches");

  return {
    mode: "firebase",
    uid,
    async getParty(code) {
      const s = await fs.getDoc(partyRef(code));
      return s.exists() ? s.data() : null;
    },
    async createParty(code, data) {
      await fs.setDoc(partyRef(code), data);
    },
    async updateParty(code, patch) {
      await fs.updateDoc(partyRef(code), patch);
    },
    watchParty(code, cb, onError) {
      return fs.onSnapshot(
        partyRef(code),
        (s) => cb(s.exists() ? s.data() : null),
        onError
      );
    },
    watchMembers(code, cb, onError) {
      return fs.onSnapshot(
        membersCol(code),
        (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        onError
      );
    },
    async setMember(code, id, data) {
      await fs.setDoc(fs.doc(membersCol(code), id), data);
    },
    async updateMember(code, id, patch) {
      await fs.updateDoc(fs.doc(membersCol(code), id), patch);
    },
    async deleteMember(code, id) {
      await fs.deleteDoc(fs.doc(membersCol(code), id));
    },
    async getMatch(code, giverId) {
      const s = await fs.getDoc(fs.doc(matchesCol(code), giverId));
      return s.exists() ? s.data() : null;
    },
    async getAllMatches(code) {
      const s = await fs.getDocs(matchesCol(code));
      return s.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async replaceMatches(code, matches) {
      const old = await fs.getDocs(matchesCol(code));
      const batch = fs.writeBatch(db);
      old.docs.forEach((d) => batch.delete(d.ref));
      for (const [id, data] of Object.entries(matches)) {
        batch.set(fs.doc(matchesCol(code), id), data);
      }
      await batch.commit();
    },
  };
}

function createDemoStore() {
  const KEY = "santa-demo-db";
  const channel = "BroadcastChannel" in window ? new BroadcastChannel(KEY) : null;
  const listeners = new Set();

  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || { parties: {} };
    } catch {
      return { parties: {} };
    }
  };
  const write = (db) => {
    localStorage.setItem(KEY, JSON.stringify(db));
    channel?.postMessage("changed");
    notify();
  };
  const notify = () => listeners.forEach((fn) => fn());
  channel?.addEventListener("message", notify);
  window.addEventListener("storage", (e) => e.key === KEY && notify());

  const party = (db, code) => db.parties[code];
  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const subscribe = (fn) => {
    listeners.add(fn);
    queueMicrotask(fn);
    return () => listeners.delete(fn);
  };

  // Demo identity: a random id per browser (add ?profile=name to the URL to
  // pretend to be a different person in another tab).
  const profile = new URLSearchParams(location.search).get("profile") || "";
  const idKey = "santa-demo-uid" + profile;
  let uid = localStorage.getItem(idKey);
  if (!uid) {
    uid = "demo" + crypto.getRandomValues(new Uint32Array(2)).join("");
    localStorage.setItem(idKey, uid);
  }

  return {
    mode: "demo",
    uid,
    async getParty(code) {
      return clone(party(read(), code)?.data ?? null);
    },
    async createParty(code, data) {
      const db = read();
      db.parties[code] = { data, members: {}, matches: {} };
      write(db);
    },
    async updateParty(code, patch) {
      const db = read();
      if (!party(db, code)) throw new Error("Party not found");
      Object.assign(db.parties[code].data, patch);
      write(db);
    },
    watchParty(code, cb) {
      let last;
      return subscribe(() => {
        const next = JSON.stringify(party(read(), code)?.data ?? null);
        if (next !== last) { last = next; cb(JSON.parse(next)); }
      });
    },
    watchMembers(code, cb) {
      let last;
      return subscribe(() => {
        const m = party(read(), code)?.members ?? {};
        const next = JSON.stringify(m);
        if (next !== last) {
          last = next;
          cb(Object.entries(JSON.parse(next)).map(([id, d]) => ({ id, ...d })));
        }
      });
    },
    async setMember(code, id, data) {
      const db = read();
      if (!party(db, code)) throw new Error("Party not found");
      db.parties[code].members[id] = data;
      write(db);
    },
    async updateMember(code, id, patch) {
      const db = read();
      Object.assign(db.parties[code].members[id], patch);
      write(db);
    },
    async deleteMember(code, id) {
      const db = read();
      delete db.parties[code]?.members[id];
      write(db);
    },
    async getMatch(code, giverId) {
      return clone(party(read(), code)?.matches[giverId] ?? null);
    },
    async getAllMatches(code) {
      const m = party(read(), code)?.matches ?? {};
      return Object.entries(clone(m)).map(([id, d]) => ({ id, ...d }));
    },
    async replaceMatches(code, matches) {
      const db = read();
      db.parties[code].matches = clone(matches);
      write(db);
    },
  };
}

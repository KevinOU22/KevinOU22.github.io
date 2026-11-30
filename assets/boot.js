// Runs before first paint: hide unbuilt pieces so the crew can build them.
// If main.js never takes over, show everything after a few seconds.
(function () {
  var root = document.documentElement;
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var off = false;
  try { off = localStorage.getItem("ko-crew") === "off"; } catch (e) { /* private mode */ }
  if (calm || off) return;
  root.classList.add("build", "welcoming");
  setTimeout(function () { if (!root.classList.contains("crew-ready")) root.classList.remove("build", "welcoming"); }, 4000);
})();

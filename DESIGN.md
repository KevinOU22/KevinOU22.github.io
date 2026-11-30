---
name: Kevin Ou
description: A dark design canvas built live by a crew of colored cursors, each one a different side of Kevin.
---

# Design

Replaced on 2026-11-29. The previous design (a junk-journal stamp-rally book) is in git history before branch `redesign/cursor-crew`.

## Look
- Dark canvas `#0b0c10` with a faint 24px dot grid, like a design tool's artboard.
- Cards: `#14161c`→`#191c23` gradient, 1px `#242833` border, 16px radius.
- Type: system sans (SF Pro on Apple), heavy and tightly tracked for headings; system mono for tags, labels and meta.
- Accents: gold `#ffc233` (awards), green `#3ddc97`, red `#ff5a5f`, indigo `#6e8bff`. Cursor colors are golden-angle hues, `hsl(i·137.5°, 92%, 67%)`.

## The crew (assets/main.js)
- Every piece marked `data-build` is built by a cursor when its section scrolls in: `type` (text typed with a caret, I-beam cursor), `frame` (selection box dragged out, with a size readout), `drag` (card picked up from a loose spot and dropped in place), `pop` (clicked in), `img` (photo stretched open from its corner, showing pixel size).
- Children wait for their parent frame. Sections that scroll away mid-build finish instantly; keyboard focus finishes a section too.
- Idle cursors ride along with the screen while you scroll; working ones stick to the content.
- After 2.2s with no scroll and nothing left to build, everyone runs to the visitor's pointer (or the screen center on touch) and huddles; the next scroll bursts them out.
- 30 cursors on desktop, 14 under 760px. Off entirely with `prefers-reduced-motion`. A header toggle turns the crew off (remembered), and the footer button rebuilds the page.
- Hidden states use opacity and transparent text color only, so content stays readable to screen readers before it is built. `assets/boot.js` adds the `build` class before first paint and removes it after 4s if main.js never runs.

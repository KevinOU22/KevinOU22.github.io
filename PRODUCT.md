# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Plain static HTML, CSS, and JavaScript, with no framework and no build step. It is hosted on GitHub Pages from the repo `KevinOU22/KevinOU22.github.io` and served at https://kevinou22.github.io.

## Users

There is a mix of visitors. All of them look Kevin up from LinkedIn, Instagram, or a link he shares, and they want to know who he is in a minute or two:

- college admissions officers and summer-program reviewers
- internship, research-program, and competition judges
- friends and peers

## Product Purpose

This is Kevin Ou's personal website. It is one page that shows who he is: a Valley Christian High School student (class of 2028) who builds businesses, leads clubs, plays percussion, takes photos, and codes. Success means a visitor leaves remembering him as a specific person and can reach him through LinkedIn, Instagram, GitHub, or email.

## Positioning

The site is a dark design canvas that gets built live as you scroll, by a crew of colored cursors, each tagged with one of his activities written like a file path ("music/snare.wav", "mun/co-president"), rather than a resume template. His range is wide: DECA business plans, Model UN leadership, Scouts, a symphony tour of Japan, nonprofits, coding projects, and photography. That range is the point, so it is shown as collected pieces of a life, not as a list.

## Operating Context

- It is often opened on a phone from an Instagram bio or a LinkedIn profile, and sometimes on a laptop by a reviewer.
- It is one page: no multi-page navigation, and the whole story sits in one scroll.

## Capabilities and Constraints

These are requirements the user stated:

- one page
- dark theme
- a crew of multiplayer-style cursors (about 30 on desktop) that type, drag, and draw each section into place as it scrolls in
- a welcome screen with a Start building button before the build begins, then a prompt to scroll
- when scrolling stops, a thin vertical slit opens and the crew shoots into it sideways from the right, back to back; scrolling again pops them back out of it
- interaction everywhere: most elements should react to hover, click, or drag

Constraints:

- Desktop and phone both have to work. Touch devices have no cursor, so the trail and hover effects need touch equivalents or graceful absence.
- No phone number or home address on the public site.

## Brand Commitments

- Name: Kevin Ou.
- Voice: plain, friendly, first person, and short. He is a high school student, so avoid corporate puffery.

## Evidence on Hand

The source of truth is the Google Drive doc "Kevin Ou - Resume" (updated 2026-11-09). The user confirmed it.

Education:

- Valley Christian High School, San Jose, CA, graduating 2028
- 4.71 weighted GPA
- Current courses: AP US History, AP Calc AB, AP CS A, AP Lang, AP Physics 1, Photographic Design Studio Honors
- AP exam scores: World History 4, Precalculus 4 (self-studied)

Honors:

- DECA International Business Plan: 3rd at CA State, qualified for ICDC, and won an Award of Excellence at ICDC (2025–26)
- DECA Mock Conference: 1st in Principles of Entrepreneurship Roleplay
- SCVMUN Verbal Commendation
- Mock Trial Providence Cup: Rookie Team Finalist (2026–27)
- Order of the Arrow
- Life Scout

Activities:

- **DECA**:
  - Eco Wrap, a sugarcane-bagasse packaging concept. Its International Business Plan (22-page PDF, April 2026) was written with Michael Qi and Zixuan Wang. The full PDF and page images ship at assets/plan/.
  - Solviva, solar pay-per-crate cold storage for farmers in Bangladesh
- **Model UN**:
  - Co-President since 2026 and a delegate since 2024
  - Teaches the training lessons for a club of 10–15 members
  - Has competed at Stanford MUN, South Bay MUN, and SCVMUN
- **Boy Scouts Troop 485**:
  - Senior Patrol Leader (Feb–Aug 2025)
  - Also served as ASPL, Troop Guide, Patrol Leader, Instructor, and Librarian
  - Working toward Eagle
- **California Youth Symphony**:
  - Senior Orchestra percussionist: snare, timpani, and auxiliary percussion
  - Japan tour, summer 2026: 4 concerts in 9 days across Osaka, Kyoto, and Tokyo
- **Mock Trial**: witness at the Providence Cup, bailiff at county
- **Tri City Band Corps**: Recruitment Officer
- **Soundshine**: plays guitar, bass, and drums at monthly charity shows at farmers markets and senior homes
- **Canvas for Change**: founder of a free art program for students in grades 3–8

Skills:

- business plans, market analysis, pitching
- Java
- photography
- percussion, guitar, bass
- fluent Mandarin

Extras the user approved:

- Coding projects:
  - Vibe Theater: a Mac notch overlay app in Swift/SwiftUI
  - Pulse Island: a live activity panel for Claude Code in TypeScript, open source at github.com/KevinOU22/pulse-island
  - study-map-skill: public on GitHub, turns a study guide into an interactive study app
- Photography: the Photographic Design Studio Honors class, the Behold Project, and a Scholastic Art & Writing entry in progress

Links:

- LinkedIn: https://www.linkedin.com/in/kevin-o-841841398
- GitHub: https://github.com/KevinOU22
- Email: kevinouzhou@gmail.com (approved for display)
- Instagram (three accounts):
  - personal: @iamkevin22_ (https://www.instagram.com/iamkevin22_/)
  - DECA: @deca.3.skm (https://www.instagram.com/deca.3.skm/)
  - business: @official.bbcproductions (https://www.instagram.com/official.bbcproductions/)

Photos (supplied by Kevin, in assets/photos/, metadata stripped):

- me-camera.jpg: Kevin shooting with a red camera in Japan (cover polaroid)
- behold-cranes.jpg: Behold project, hanging paper cranes
- scholastic-lake.jpg: dock at dusk, his likely Scholastic pick
- japan-shinkansen.jpg: shinkansen platform, Japan tour summer 2026
- studio-columns.jpg: Kevin with his Canon in a colonnade
- headshot.jpg: formal headshot in a suit, on the Find me postcard

Still absent, and not to be fabricated: quotes or testimonials.

## Product Principles

1. Show range as one person. Every activity belongs to the same curious, hands-on kid, so don't split him into a resume grid.
2. Facts stay exact. Awards, dates, and numbers come straight from the resume, and nothing is inflated.
3. Play rewards attention. Interactions should reveal more about Kevin, not just decorate.
4. Reachable in one tap. The links are always easy to find, especially on a phone.

## Accessibility & Inclusion

- Respect `prefers-reduced-motion`: the crew and build animation are off and everything shows at once. Visitors can also switch the crew off from the header.
- Content stays readable and navigable by keyboard, and no fact is locked behind a hover-only interaction.

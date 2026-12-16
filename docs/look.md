# The look

0.6 brings both layers into one new look, designed first as mock-ups ([design/0.6/](design/0.6/README.md)) and built in
steps 28 to 36 ([roadmap.md](roadmap.md)). This file says where the look's code is and who changes what.

## Parts and their owners

Every rule of the site's stylesheets sits in one marked block, named after a part in
[design/0.6/coverage.md](design/0.6/coverage.md):

```css
/* ── part: hero (step 29) ── */
…
/* ── end: hero ── */
```

The step in the marker is the step of 0.6 that brings the part into the new look. A step changes the rules inside its
own blocks and nowhere else, so steps 29 to 35 never edit the same lines. Two blocks are nobody's to restyle:

- `tokens` (step 28): the colour set's tokens, and only those.
- `shared`: rules every part leans on (the reset, type, buttons, fields, tags, the segmented control). No later step
  edits them; a part that needs something different overrides it inside its own block.

A rule that serves one part but was written beside another stays in the block of the part it serves. A part's rules
keep their order inside its block, and the blocks of one file are in the order of each part's first rule, so laying
the files out moved no rule past another that could set the same property on the same element with equal specificity:
step 28 checked every pair of moved rules, and compared every element's computed style on every screenshot view, old
stylesheets against new.

| File | Its blocks, in order |
|---|---|
| `site/templates/home.html` (the home page's own style) | tokens, shared, columns (30), header (29), hero (29), intro (29), records (29), lanes (29), board (29), events (30), reel (30), book (30), footer (30), phone-bar (29), signup (31) |
| `public/ui.css` (both pages' controls and windows) | shared, windows (31), signup (31), toasts (31), events (30), board (29), book (30), crew (30), reel (30), viewer (31), claim (31), faq (30), notes (31), preview (31), questions (31) |
| `public/sections.css` (the home page's sections and layouts) | tokens, shared, banner (29), hero (29), intro (29), records (29), lanes (29), columns (30), reel (30), faq (30), library (30) |
| `public/admin/admin.css` (the portal) | tokens, shared, frame (32), passwords (32), messages (32), team (32), event (33), sign-ups (33), email (34), payments (32), details (33), results (33), photos (33), media (34), search (32), today (32), portal-events (32), more (32), setup (32), help (32), door (33), portal-waitlist (33), bookings (32), volunteers (33), numbers (34), activity (34) |
| `public/admin/editor.css` (Editor Mode) | editor (35) |

The parts and their owners, from coverage.md:

| Step | Parts |
|---|---|
| 28 | tokens |
| 29 | banner, header, phone-bar, hero, intro, records, lanes, board |
| 30 | events, reel, book, crew, faq, footer, library, columns (the 0.2 sections' left and right layouts) |
| 31 | windows (`dialog.sc-dlg` and its parts), signup, claim, notes, viewer, toasts, questions (the forms' questions), the gallery's and the pay page's own files, preview |
| 32 | sign-in, passwords, frame (the bar, the five places, "?", the status line, the portal's sheets and toasts), today, search, portal-events (Events), bookings, messages, more, help, setup, payments, team |
| 33 | event (an event's screen and its parts' tabs), sign-ups, door, results, details, photos (an event's Photos part, and the photo list the media screen shares), portal-waitlist, volunteers, new-event |
| 34 | media (`#media`'s own parts), email, numbers, activity |
| 35 | editor |

A part with no rules of its own yet (sign-in and new-event lean on shared rules) gets its block when its step first
needs one, in the file where its rules go.

The screenshot views are grouped the same way: at the end of `e2e/support/views.js` one marked block per step names the
views that step owns (coverage.md, "The screenshot views and their owners"), and a step adds its new views inside its
own block. A view's set views go with it. Every view is owned exactly once, or the run stops.

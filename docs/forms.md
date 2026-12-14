Forms and the waiver (step 15): the questions in the document, on the page, the version rules, the waiver and the portal.

# Forms and the waiver (step 15)

The team adds questions to the four public forms in Editor Mode, without a developer: sign-up, the booking request, the
volunteer form and "Message the team" (the claim window and the pay page take none). The answers are kept with the
sign-up, each person or the message, as they were asked, and each sign-up keeps the waiver it accepted, word for word.
The decisions of December 12, 2026: one answers field, saved with the questions as asked; the server checks each answer
against the questions of the version the visitor saw; the core sign-up fields stay locked; a question never changes a
price; owners and staff both edit and publish.

**Answers are personal information**, handled like contact details: never logged, never in an `audit_log` row, never in
any public route's answer; removed with their sign-up or message; shown only in the portal, the CSV and the team's
emails. The Editor says so above every form's questions: "Ask only what you need, and never for card, bank or ID
numbers."

## The document (schema 4)

- `forms` is `{ signup, booking, volunteer, contact }`, each `{ questions }`, at most 10 a form (`QUESTIONS_MAX` in
  `spec.js`).
- A question is `{ id, label, help, type, required }` and, by its type and form, only:
  - `options` for `choice` and `choices`: 2 to 20, each `{ id, label }`, the label at most 60 characters;
  - `min` and `max` for `number`: whole numbers from -1,000,000 to 1,000,000, or null;
  - `from` and `to` for `date`: `YYYY-MM-DD`, or null;
  - on sign-up only, `ask` (`signup`, once per sign-up, or `person`, for each person), `people` (with `person`:
    `everyone`, `adults` or `youth`) and `events` (empty for every event, or up to 20 event slugs).
- The label is one plain line of at most 120 characters, `help` at most 200 (rich, bold and links only). The seven types:
  `short` (one line, at most 120), `long` (lines, at most 1,000), `choice` (buttons for up to 6 options, a select for
  more), `choices` (tick any), `tick` (one box; required means it must be ticked), `number` and `date`.
- Ids (a question's and an option's) match `^[a-z][a-z0-9-]{1,31}$` and are unique in their form or question. The Editor
  makes a question's id from its first label (`SCEDITCORE.idFrom`) and never changes it after the first save.
- **The core sign-up fields are not questions** and cannot be changed or moved: the names, adult or youth, email, phone,
  the waiver and its signature, the guardian box, photo permission and the privacy note. No answer changes a price.
- **The checks** (`validate`), beyond step 14's: `too_many_questions`, `bad_question_id`, `duplicate_question`,
  `bad_question_type`, `not_flag` (required), `bad_options`, `duplicate_option`, `bad_range` (min after max, from after
  to), `bad_scope` (ask, people, events), and a field the type or form does not take (`bad_range`, `bad_options` or
  `bad_scope` for those, `unknown_key` for anything else).
- **The upgrade** (`lib/site/upgrade.js`, 3 to 4): `forms` with four empty lists, and the 15 words step 15 added
  (`WORDS_15`: the browser's checks on answers, "Not answered", "Your answers") with their default text where the
  document lacks them. With no questions none of them shows, so every earlier version draws as before, and a schema 1, 2
  or 3 version comes up through each step in turn.
- No new column for the document: `site_changed_keys` (replaced in 0011) and `countChanges` count `forms` as one key,
  and a test holds them equal.

## On the page

- With no questions nothing changes, pixel for pixel: the forms add no markup and no class, and the earlier screenshots
  pass unchanged.
- The home page's `#sc-site` block carries `forms` (the four forms' questions) and `version` (the number of the version
  drawn, 0 for the default document). The gallery and the pay page carry neither.
- `SCRULES.questionsFor(form, { event, division })` decides which questions apply, the same rule as `questionsFor` in
  `lib/forms.js` (`test/rules.test.js` keeps them equal). A sign-up question with events is asked only on those
  events.
- `ui.js` draws them with one set of helpers, after each form's own fields:
  - sign-up: each person's questions under that person on step 1 (for their division and the event), the sign-up's own
    on step 2 after the contact details, and every answer in step 4's review ("Your answers", with "Change" back to
    the step);
  - booking: after the request's fields;
  - volunteer: in the role's form, after "Take a spot";
  - "Message the team": in the window, after the message.
- The browser checks each answer in the page's words ("Answer this question.", "Tick this box to go on.", "Choose at
  least one.", "Use a whole number.", "Use a number from 1 to 500.", and the date checks), shows the first problem and
  focuses its field. The server checks again.
- Every form posts `site_version` (when the page has one) and `answers`, `{ <question id>: value }`; on sign-up each
  person's go in `people[i].answers`. `POST /api/register` and `POST /api/message` take bodies of up to 32 KB (10 KB
  before). A claim that sends either is refused (`invalid_claim`).

## The version rules

The server never takes the questions from the browser. It reads the version the page names (`site_form_version` in
0011, through `lib/form-store.js`) and checks every answer against that version's questions (`resolveFormVersion` and
`readAnswers` in `lib/forms.js`):

| The page's version | Answer |
|---|---|
| The live version, or none named | Checked against its questions |
| Stopped being live (the next publish) less than 24 hours ago (`LIVE_GRACE_MS`) | Checked against its questions: a tab left open across a publish still sends |
| Stopped more than 24 hours ago, or a number no version has | 409 `form_changed`, "This form has changed. Reload the page and try again." |
| A version never published (a draft, in the Editor's frame or a shared preview link) | 409 `preview_only`: sign-up "This is a preview, so nothing was sent. Sign up on the live page.", messages "This is a preview, so nothing was sent. Send it from the live page." Nothing is saved |

- 0 is the default document: live while nothing is published, and for 24 hours after the first publish.
- An answer to a question that version does not ask (or does not ask this person, or on this event) is refused with
  `form_changed`; a required question left empty, a value of the wrong kind or out of its range is a 400 on that
  answer's field (`answers.<id>` or `people.<n>.answers.<id>`), in the browser's words.
- **Saved answers** are every question asked, in the form's order, each `{ id, label, type, value, shown }`: the label as
  it was asked, the value as read (text, an option id, option ids in the options' order, `true` or `false`, a whole
  number, `YYYY-MM-DD`, or null) and `shown`, the answer in words (a choice's label, choices' labels joined by "; ",
  "Yes" or "No"), `''` when not answered. At most 32 KB as text (`ANSWERS_MAX_BYTES`), on the sign-up, each person and
  the message, with `form_version`.

## The waiver

- The waiver a sign-up accepts is the version's own words for it: step 3's heading (with the event's name filled in),
  the short text and the full text (`waiverOf` in `lib/forms.js`). `/api/register` hashes `[title, text, full]` as JSON
  in UTF-8 with sha256 (`node:crypto`).
- `waiver_texts` keeps one row per wording ever accepted, by its sha256. `register_signup_v2` inserts it `on conflict
  (sha256) do nothing` and links the sign-up to it (`waiver_id`), with the version whose words they were
  (`waiver_version`). Rows are only ever added: service_role may select and insert, never update or delete, and a
  wording in use cannot be deleted (`on delete restrict`). Sign-ups from before step 15 have none.
- In the Editor, the sign-up window's group (`#editor/window-signup`) says "Changing the waiver changes what new entrants
  agree to. Everyone who signed up before keeps the waiver they accepted." When the draft's waiver differs from the live
  one, the publish sheet says "The waiver changed" and "Publish now" waits for "I have read the new waiver".

## In the portal

- **Sign-ups**: an open sign-up shows its answers ("Answers": the sign-up's own, then each person's under their name),
  and "Accepted the waiver of version N" with "Read it", which opens "The waiver they accepted": the heading, the short
  text and the full text exactly as step 3 showed them, and when the wording was first accepted (`GET waiver?id=`).
  Before step 15: "Signed before waiver versions were kept." The search also finds a sign-up by an answer, as shown.
- **Messages**: a booking request, volunteer offer or message with answers shows them under the message. The team's
  notice email lists them too ("Answers", each "label: answer", in the text and the HTML).
- **The CSV** gains "Waiver version" after "Signed up (New York)", then one column per question asked on the event,
  headed by its label as last asked: the published sign-up form's questions first, in its order, then those no longer
  asked, in the order they first appear. A sign-up question's answer is on each of its people's rows, a person's on
  theirs. The same leading-character rule applies to answers as to every value.

## In Editor Mode (the Forms groups)

- "Forms" in the outline, after Lists: one group per form, `#editor/form-signup`, `form-booking`, `form-volunteer` and
  `form-contact`, named as `FORM_NAMES` in `spec.js`. Each has "Its words" (the form's own window or section group),
  "Show in the preview" (the frame opens the form, `sc-open`), the privacy line, and the questions in order: each row
  with its label, its type in words, Required (or "Must be ticked") and, on sign-up, where it is asked ("Each person:
  youth only · jun15"); Up, Down, Duplicate and Delete (Undo in the toast); drag on a computer; open for its fields.
- **Add a question** opens a picker of the seven types, each with its name and one line. A question's fields: the
  label, help, Required, the options (add, remove, up and down), the least and the most or the earliest and the latest
  day, and on sign-up "Asked" (once per sign-up or for each person), "Who" (everyone, adults only, youth only) and
  "Events" (every event, or the events chosen from the overview's list, newest first). A question the live version asks
  says "Answers already given stay with their sign-ups, as they were asked."
- **Phones** (under 768 px) edit the words only: "Adding and arranging questions is on a tablet or computer."
- **Saving**: adding, moving, deleting and changing a type or a choice are structural, saved one second after the last
  change, and the preview reloads; typing in a question's words saves on the usual timer.
- **The changes list** reads "Sign-up: question added, T-shirt size", "question removed, …", "question changed, …" and
  "questions reordered". "Find any text" also searches each question's label, help and options' labels.
- **On a preview deployment**, as before: drafts save (the live draft), publishing is refused.

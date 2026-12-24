The team portal (Layer 2): the portal in 0.5, its five places and Today, its routes, entrants, payments and check-in,
event day at the door, the waitlist and the team's notes, messages and volunteers, numbers and activity, emailing,
events and results, sessions and Auth.

# The team portal (Layer 2)

`/admin` is a signed-in portal for the Sunset Circuit team, built phone first. It is plain markup in `public/admin/`,
and from steps 32 to 35 it is in the 0.6 look: the kit's components, in the colour set each person chooses under More
([look.md](look.md)). Every call it makes goes through `window.SCADMIN` in `public/admin/api.js`, and from step 19 every
`SCADMIN` function sends through `SCAPI.send` in `public/api.js`, the one way the browser calls the server: one timeout
per call (20 seconds, 58 for a batch of emails, 30 for the link check), a GET sent once more after one second when there
is no answer or a 502, 503 or 504, and a POST never sent again by it (see "Calling the server" in [site.md](site.md)).
The one resend is the portal's own, as before: after a 401 `signed_out`, `GET me` refreshes the session and the call is
sent once more. There is no public sign-up of any kind: the first owner is made by hand (see `README.md`) and everyone
after is added from the Team screen.

## The portal in 0.5

0.5 (steps 22 to 27) left the portal in five places, each one tap away: a bar at the bottom on a phone, a row under
the header on a computer. What each holds:

- **Today** (`#today`): only what is waiting for someone, each with how many and a tap to it; the next event with its
  people, spots left, volunteers and Check-in; and the search for a person, a pass code, a message or an event.
- **Events** (`#events`): every event, and each event's screen: its sign-ups with check-in and payments, the door
  screen (`/door`) with scanning and walk-ups, Results, Details, Photos, the Waitlist and the Volunteers. Bookings and
  a new event (owners, also from an earlier one) open from here.
- **Messages** (`#messages`): what came in from the site, contact messages, booking requests, volunteer offers and
  result claims, filtered by kind and status, with Mine (handed to you); replies by email with the thread, Hand to…, a
  booking's stage and a volunteer's state.
- **Editor** (`#editor`): Editor Mode, the public site's words, photos, layout, colour set and forms, and publishing.
- **More** (`#more`): Photos and video, Numbers, How the site is set up, How do I… (the help), Portal colours (step
  28), Change password and Sign out for everyone; Email, Team, Payments and Activity for owners.

Every screen has a "?" that opens its help topic, and the help (`#help`) answers "How do I…" for the whole portal.

## The portal in five places (step 23)

Step 23 put the portal in five places, each one tap away: **Today**, **Events**, **Messages**, **Editor** and
**More**. Everything else opens from one of them, and every old address still works.

- **On a phone** (under 1000 px wide) the five are a bar at the bottom, above the phone's own home bar
  (`env(safe-area-inset-bottom)`): an icon and a word each, every one at least 44 px tall. Messages carries the number
  of new messages, and a screen reader hears it as "Messages, 3 new" (the link's name). **On a computer** the same five
  sit under the header. The header holds the logo and who is signed in, and on a computer the search; Sign out and
  Change password moved to More (Sign out is also on the screen that asks for a new password, which cannot reach More).
- The place a screen belongs to is marked `aria-current="page"`, also from inside it: an event, its door screen, a new
  event, Bookings (step 26) → Events;
  Photos and video, Email, Team, Payments, How the site is set up, Numbers and Activity (step 27) and the help → More.
- **Editor Mode on a phone** hides the bar, so the editor has the whole screen; "← Portal" at its top goes back to
  Today. On a computer the bar stays.
- **Addresses.** `#today` (the first screen, and `#overview` from before is replaced by it), `#events`, `#bookings`
  (step 26), `#messages/<filter>` and `#messages/<filter>/<id>` (one message, opened), `#event/<slug>` with `/results`,
  `/details`, `/photos`, `/waitlist` (step 25), `/volunteers` (step 26), `/door` (the door screen, step 24), `/signup/<id>` (one sign-up, opened and scrolled to, its button focused, also after a reload;
  "That sign-up is not on this event any more." when it has gone) or `?show=all|not_in|unpaid|no_photos` (the list
  filtered), `#new-event`, `#editor/...`, `#more`, `#media` (with `/unfinished` for the unfinished uploads),
  `#email` (owners, with `/unfinished`), `#team` (owners), `#payments` (owners), `#numbers` (step 27, with `/<slug>`
  and `?compare=<slug>,<slug>`), `#activity` (owners, step 27), `#setup` and `#help`, `#help/<id>`.
  An owner's address opens nothing for staff.

### Today

`#today`, from `GET today`: the day (step 48), what needs you, the next event, and the search.

**The day** (step 48, `public/admin/portal-sky.js` draws it, `portal-today.js` words it), a band at the top:

- **On an event's day**: the sky at this hour over New York, the sun on its arc from sunrise to sunset, the marks Doors,
  Start and Sunset, and the time. It moves on by itself each minute. Beside it how many are in, of those going, with a dot a
  person up to 60 and a bar after that; what was taken today (owners; sign-ups marked or paid today, in New York); and the
  waivers still to sign.
- **On another day**: the next event's own sunset (step 46's `sunset.js`), how many days off it is, and today's sky as a strip
  at its edge. With nothing planned: today's sky and "Nothing planned yet".

Under it, one Sun button at most, the next job, from the clock and from what is done (`jobOf` in `lib/admin/today.js`, pure and
tested by the minute):

| When | The job | Opens |
|---|---|---|
| Before the doors | "Get the door list ready", with how many are not paid | Its Sign-ups, the unpaid ones (`#event/<slug>?show=unpaid`) |
| From the doors to the start | "Check people in", with how many are still to come | Its door (`/door`) |
| From the start, a challenge with no results | "Enter results", with how many challenges | Its Results; "Put the results on the site" as a quiet link once one result is in |
| Results in, two level for one of a challenge's first three places | "Check the ties" | Results, the first tied row (`/results?at=ties`); the quiet link again, for a tie can be a true one |
| Results in | "Put the results on the site" | Results, its button (`/results?at=publish`) |
| Results on the site, and nobody emailed since | "Send everyone the results" (owners, while email is on) | Email entrants, open (`#event/<slug>?do=email`) |

The last four go on for seven days after the event, so results entered the next morning still have their job. An event with no
check-in time opens its doors at its start; a published event nobody signed up for has no email to send. Staff are never given the
email's job, and never see what was taken: neither is in their answer.

**What needs you** lists only what is waiting, each with how many, each a row that opens its place already filtered.
The rows and their order come from `lib/admin/today.js` (pure, and unit tested); `public/admin/portal-today.js` words
them. A row a role may not act on is never in that role's answer.

| Row | Who | When | Opens |
|---|---|---|---|
| "N result claims to check" | owners, staff | per event with open claims | the event's Results |
| "N new messages" (bookings, volunteers, claims) | owners, staff | any new message | `#messages/new` |
| "N messages handed to you" (step 26) | owners, staff | messages handed to the one signed in and not done | `#messages/mine` |
| "N booking requests waiting for an answer" (step 26) | owners, staff | booking requests still New (no stage), not done and with no reply | `#messages/bookings` |
| "<event>: its day has passed", with **Mark it past** | owners | an open or closed event after its date | marks it past there |
| "N results not published" | owners, staff | an event from its date on with results not published | the event's Results |
| "N unpaid sign-ups · $X owed" | owners, staff | an open or closed event in the next 14 days | `#event/<slug>?show=unpaid` |
| "N people on the waitlist for <event>, and a spot is free" (step 25) | owners, staff | an open event from today on with a capacity, a spot free and someone waiting (or offered a spot and not signed up) | the event's Waitlist |
| "N volunteers to confirm" (step 26) | owners, staff | the next event (as below) has volunteer offers still Offered | the event's Volunteers |
| "No flyer yet", with the event and its date (step 40) | owners, staff | an open event in the next 30 days with no flyer on the site (none, or only hidden ones) | the event's Photos |
| Pass emails waiting, with the batch-by-batch send | owners | email on and passes waiting | sends them there |
| "N payments to check" | owners | flagged payments nobody dealt with | `#payments` |
| "N emails to entrants not finished" | owners | unfinished messages to entrants | `#email/unfinished` |
| "N uploads not finished" | owners | uploads unfinished for more than 24 hours | `#media/unfinished` |
| "Changes to the site not published", by whom and when | owners, staff | a site draft | `#editor` |

With nothing waiting: "Nothing needs you right now." A source that could not be read leaves its rows out and the
screen says once, at the bottom, "Some things couldn't be checked. Refresh to try again." Each row is kept by its id:
a refresh draws again only a row that changed. Today reloads with **Refresh**, every 60 seconds while it shows, and
when the tab is looked at again, never while Mark it past or the pass emails are on their way.

**Next event**: the one the home page features (`featured` in `public/shared/rules.js`), with its date and time, its
venue (step 37; its city where it has none) and how many days away, going, spots left (or No limit) and the crew:
"3 of 17", the volunteers the team has confirmed for it (step 26) of the spots the site's crew roles offer in all
(step 37; the volunteers who offered, as before, where either number cannot be read). Then **Check-in** (from step 24
its door screen, `#event/<slug>/door`, with the find box focused; its Sign-ups with Find focused before) and
**Sign-ups**; from step 48 Check-in is a Ledge, for the day's job is the screen's Sun. With none: "No event coming up.", what
will be there, and for owners **New event**.

**Search**: one box, "Find a person, pass code or message", at the top of Today on a phone and in the header on a
computer (typing there opens Today). Two letters or more: people (by name with or without accents, email, phone or
the last characters of a pass code, with or without dashes, and from step 25 by every word of their sign-up's team
note, marked **Note**, the note itself never shown), from step 25 people on a waitlist (by name or email, in a
**Waitlist** group with their state), messages (by name, email or words, and from step 26 by every word of a reply the
team sent to it, its subject or its body; the message's own first line is shown, never the reply's) and events (by name
or slug), at most 10 of
each, newest first, with "N more. Type more of it to narrow the search." A person opens their sign-up
(`#event/<slug>/signup/<id>`), someone on a waitlist their event's Waitlist, a message opens in Messages, an event its
screen. The latest search wins: an
answer to an earlier one is dropped.

A search holds names, emails and phone numbers: it is never logged, never in an audit row and never in an address the
server sees (the query goes in the request, the screen keeps it in page memory only). Logs carry a code and the
counts. The words go in the request header `x-search`, URI-encoded; a `?q=` in the address is refused (400
`search_in_address`), because Vercel's logs keep every address with its query. Until migration 0013 is applied the
search answers 503 `search_not_ready` and the box says "Search isn't ready yet." Until 0015 is applied it answers as
step 23 made it, with no Waitlist group and no notes, and until 0016 is applied a reply's words find nothing.

### Events, Messages and More

- **Events** (`#events`, from `GET overview`, and from step 48 `GET timeline` beside it): a line in time down the side, with
  the sun where we are now. A row is an event with its status, date ("its day has passed" when it has), going, spots left and
  unpaid, and opens it.
  - **Past**, sunk into wells, oldest first: also who won (the most points over the challenges; two level are both named, more
    are counted) and how many came (checked in, or before the door list the people its results name); a past event says no
    spots left. The latest three show, the rest are folded in "Earlier events (N)". One whose day has passed and is not marked
    past is among them, never folded.
  - **Today**, with the sun.
  - **The next event**, the one the home page features, raised: its own sunset, the days to it, its numbers, and what is ready,
    each a link with a word and a mark: Page (it has a time and a place; to its Details), Flyer (Photos), Volunteers (confirmed,
    of the crew's spots) and Reminder (owners: an email to everyone in its last seven days; Email entrants).
  - **Later** and **Drafts · not on the site**, outlined, soonest first.

  When `GET timeline` cannot be read the rows are whole and say less. **New event** for owners, and from step 26 **Bookings** (`#bookings`, the booked requests). An
  event's screen shows, under its name, what the old overview's card
  showed and its parts do not, each a link: volunteers (to `#messages/volunteers`, and from step 26 to the event's Volunteers), new messages, the results state
  and claims to check (to its Results), and its photos and videos (to its Photos).
- **Messages** has filters, each with its count: New, Mine (step 26), Bookings, Volunteers, Claims, Messages (the
  contact form) and All, as `#messages/new`, `/mine`, `/bookings`, `/volunteers`, `/claims`, `/contact` and `/all`.
  `#messages` shows New when there are new messages, and All otherwise. `GET messages` filters in the database with
  `?kind=` and `?status=`, and from step 26 `?mine=1` (the messages handed to you and not done), so every page is full
  and "Show older messages" stays right. Until 0013 is applied the list shows everything, as before, with "Filters
  aren't ready yet." Until 0016 is applied there is no Mine, and `#messages/mine` shows All with "This isn't ready
  yet."
- **More** (`#more`): Photos and video; Email, Team and Payments (owners); How the site is set up; How do I…; Portal
  colours (step 28); Change password; Sign out.
- **Payments** (`#payments`, owners): "Is PayPal ready?" with Check now (step 50); "Is Bitcoin ready?" beside it, with See a sample invoice (step 51); the payments to check, with Open
  the event, the refund and Mark as dealt with, whenever there is one; and from step 49 the payments record: the total by way of paying, filters
  kept in the address, the list with each sign-up's receipt, Record a payment, Record a refund and Download. What it is
  and how it adds up: [payments.md](payments.md).
- **How the site is set up** (`#setup`, owners and staff): Email, Paying online and Uploads, each on or off with a line on
  what that means. From step 50 Paying online is one line, the answer of the card on Payments.
- **Help** (`#help`, How do I… under More): every topic of the portal and of Editor Mode, grouped, with one search
  over them all (`SCHELP.search(q, 'all')`). `#help/<id>` opens one topic with its steps and "Take me there". Today,
  Events, Messages, an event, Photos and video, New event, Email, Team, Payments and How the site is set up each have
  a "?" by their title that opens their topic. The topics: `public/admin/help.js` (`PORTAL` and `TOPICS`). From step 42
  the topics whose title has every word typed come first, then those with every word in the title or the keywords, then
  the rest; a curly apostrophe and a straight one are the same.

### A computer's width (step 48)

From 1100 px every place takes up to 1280 px; from 390 to 1099 all is as before, and a line of words stays under 75
characters (`admin.css`, part "widths").

- **Today**: the band across, then what needs you beside the next event.
- **Events**: the line, with the next event's card beside it, which stays in view while the line scrolls.
- **Messages**: the list beside the open message. The message stays in its own row in the page, so Tab and a screen reader meet it
  right after the row that opened it; one is open at a time, a coral edge marks its row, and one longer than the window scrolls
  by itself. Until one is open: "Choose a message to read it here…".
- **An event**: its parts in the same width (1536 px before), and its table takes the room.

### Empty places and Numbers (step 48)

An empty place says what will be there, with the one thing to do as a link (`SCDOM.empty`, the kit's `lk-empty`). On **Numbers**
one well leads: the number that changed most since the last event before it, by how many and not by percent, with "5 more than
at November Circuit" (`leading` in `charts.js`). Before its day an event is compared by its people, sign-ups and volunteers;
after it by who came as well. With no event before it, how many are going leads. The other wells are quieter.

### Where the overview's numbers went

`GET overview` stays as it was. Events (with `GET timeline` from step 48), Payments, How the site is set up and the event screen's line read it, and so do
the number on Messages and Messages' "Email is off" when the portal opens on another screen than Today
(`refreshCounts`) and, as before, Editor Mode's publish checklist and Forms group (the events). Today does not.

- "Email is off": Messages, as before, and How the site is set up.
- PayPal's state line: Payments and How the site is set up.
- The new messages tile: Today's row, and the number on Messages.
- The payments to check, tile and list: Today's row (owners), and Payments.
- The waiting pass emails, tile and send: Today's row (owners), the same send moved whole.
- New event: Events, and Today when no event is coming up.
- Each event's card: its name, status and date, going, spots and unpaid on its row in Events; going (adults and
  youth), sign-ups, unpaid and owed in its screen's numbers, as before; volunteers, new messages, the results state,
  claims and photos in the line under its name; "Date passed: mark it past" on Today (owners); its card's link is the
  row, or Today's Check-in and Sign-ups for the next event.

### Step 32: the frame and the quick places in the 0.6 look

The frame is a solid top bar (`--surface`, a hairline under it): "SUNSET TEAM" in Condensed 800 (TEAM in coral) with
"Name · Owner" under it in ink 3, and on a computer the search as a glass field. On a phone (under 1000 px) the five
places are a glass bar floating at the bottom, 64 px tall, 12 px from the sides and 14 px above the screen's end, each
place an icon over its word; the current one is in ink with its icon in coral, a short coral line under its word (step
37, so it is told without colour) and `aria-current="page"`, and Messages
carries its count on its icon, read as "Messages, 3 new". The page keeps room under its last line, so the bar never
covers it. On a computer the five are glass segmented tabs (40 px) under the top bar, centred, and the content is at
most 1152 px wide (from step 48 1280, from 1100 px). Each screen's title is Condensed 800 at 40 px with its date or line beside it in ink 3, and its "?"
a 32 px Clear glass circle with a 44 px hit area. "Opening…" is a well with its word, the status line a glass toast
above the bar, the portal's windows a centred dialog on a computer and a sheet rising from the bottom on a phone.

The quick places, in the kit ([look.md](look.md)): sign-in and setting a password as a raised card on the page's
ground, with filled fields and the error at the top of the form in `--err` with its icon (too many tries is an alert
line with a clock); Today's What needs you as a panel of rows (the count in a pill, coral for new messages, gold for
claims, outlined for the rest), the next event as a raised card with its date tile, three stats in wells, Check-in (the
Sun) and Sign-ups (Clear glass); the search's groups as panels of rows with outline tags; Events and Bookings as panels
of rows (a small date tile, the state as a status chip with its word, the unpaid as a gold count chip) with the past
folded; Messages' filters as filter chips with their counts, a row's kind as an outline tag and its status as a dot with
its word, an open message as a raised panel with its thread, Reply the Sun and a booking's stage as glass segmented
tabs; More as a panel of rows with icons, Portal colours as four raised radio cards with their swatches and "On this
browser", Change password and Sign out as Ledges; How the site is set up, Payments, Team and How do I… as
panels of rows, the temporary password in a well with Copy, a topic's steps in numbered wells. Nothing behaves
differently: the same words, roles and names, the same addresses and the same calls. What was applied, left out or done
differently: [design/0.6/applied/step-32.md](design/0.6/applied/step-32.md).

### Step 33: an event and event day in the 0.6 look

An event's screen opens with "‹ Events" as small Clear glass, the event's name in Condensed 800 at 34 px, a line in ink
2 ("Sat, Jun 15, 2030 · 5 sign-ups · $90.00 to collect") and its status and links as outline tags; its totals are wells, Owes
ringed in gold, and Open the door screen a full-width Ledge button. Its parts (Sign-ups, Results, Details, Photos, the
waitlist, Volunteers) are glass segmented tabs; on a phone the row scrolls sideways, its edges fading where there is
more, and the current part is always scrolled into view. Sign-ups: Email entrants as a panel row, Find as a sticky glass
field, the filters as chips with their counts, and each row with its people and how they pay in ink 2, a status chip
with its sign and word (✓ In, ◐ Owes in gold, ○ Paid) and a Note tag. A sign-up opens as a raised panel: its people
with Check in, Owes as a gold chip over the methods as Ledge buttons to hold and "Check in, still owes" as one more, the
payment and its changes (glass segmented tabs, a filled note), PayPal's block with its flags as chips with words, the
answers and the waiver (Read it opens it as a sheet), the team note, corrections (owners) and Email the pass again.
Remove (owners) is a Ledge that opens an alert: what is lost and what was paid, the pass code's last four and
the reason, Cancel first and Remove last; Delete on a draft's Details is the same kind of alert. The door screen:
"‹ Sign-ups" and a chip that shows while the phone has no signal or check-ins wait ("Offline · 2 to send"), its three
numbers in wells, Find as a glass field with a clear button, Scan a pass and Add a walk-up (Ledges) side
by side, the found sign-up as a raised card with Owes as a gold chip, "Paid, check in" over the methods as a grid of
Ledge buttons, "Check in, still owes" as one more, and a toast that says what was done with Undo for it. Scan is full
screen and dark in every set, with a glass frame and "Close the camera"; the walk-up rises as a sheet. Results has a
claim to check at the top, the challenges as glass tabs, Save as Ledge, the heat's rows in wells and Publish as the
Sun; Details its groups in panels, warnings with a gold rule, "Someone else saved this event" as an alert and Save
changes as the Sun; Photos Choose photos or videos as the Sun, the queue with its bars, and Show on the site as a
switch (turning it off on a photo the site uses asks first, with Hide it anyway); the waitlist and Volunteers their
states as chips and Volunteers' as glass tabs; New event lists the eight newest earlier events to start from. Nothing
else behaves differently. What was applied, left out or done differently:
[design/0.6/applied/step-33.md](design/0.6/applied/step-33.md).

### Step 34: Photos and video, Email, Numbers and Activity in the 0.6 look

Photos and video (`#media`): the photo store's meter is a panel with the kit's bar in `--tide` and its words ("412 MB of
1,000 MB"); from 80% a gold "Nearly full" chip, from 95% an `--err` chip with its sign, "Full: uploads stop" (the
server stops uploads there, as before). Uploads that never finished are a panel with Clear unfinished uploads as a
Ledge (owners; staff read that an owner can clear them). The filter is filter chips with their counts
(Everything, Hidden, Not on an event, each event); the home page's strip is four numbered slots; the gallery's order is
rows with Up and Down; the reel's and the drone's slots are media cards. Hiding or deleting a photo or video the site
uses asks first in the kit's alert, Cancel first: "Keep it shown" (or "Keep it") and then "Hide it anyway" (or "Delete
it anyway"), with where it is used; this is the same on an event's Photos part, which shares the list.

Email (owners): the composer is the whole screen on a phone (its own top bar, Close, focus kept inside) and a panel of
two columns on a computer, the form beside the email as it will look. Who gets it is glass segmented tabs (Everyone,
Unpaid, Picked, with their counts), the picks rows with the kit's checkboxes, the fields filled, "Include each
sign-up’s pass" the kit's switch, Preview a Ledge button, the preview a raised panel with the counts and the day's
limit in ink 3, and Send a test to me Clear glass. **Slide to confirm**: wherever the portal sends one email to many,
the preview ends in the kit's slide, "Slide to send 5 emails", with the preview's own count. A tap only nudges the
knob; dragging it past 90% sends, and with the keyboard the knob is a button ("Send 5 emails") that Enter or Space
sends. It sends the preview's count as `expected_count`, as the button did, so a group that has changed since is still
refused; changing the message or who gets it takes the slide away until the next preview. It is used in the composer
for an event's entrants and for Email the volunteers (step 26's audiences go through the same composer); it replaces
the browser's "Send N emails?" confirm. One email (Send a test to me, Email the pass again, a reply) stays a button,
and so do Today's waiting passes, which are each one sign-up's own email. Sending: the head says how it stands
("Sending: 2 of 5 emails sent."), the kit's bar in `--tide` with "2 of 5", Stop a Ledge that asks in the kit's
alert (Cancel, Stop), Continue the Sun, and a paused message's limit as a panel with a gold rule. The history: the kinds
as filter chips, the unfinished first as panels with Continue and Stop, then a panel of rows (the subject, the kind as
an outline tag, who sent it, the counts as chips with their words, the time in ink 3), and one message open with "Try
the N that failed again" as Ledge and who it went to as the kit's table, each state a status chip.

Numbers: Event is a filled select; Compare with past events is filter chips ("vs Oct 14"), three at most; the chart is
in a panel, its bars in `--coral` (with a `--coral-text` edge), the total so far in `--ink`, the past events in `--ink-3`,
`--mauve` and `--tide`, solid, long dashes and short dashes, and the key draws each line with its dash.
`public/admin/charts.js` writes no colour of its own: it reads every one from the tokens (`palette()`), and the chart is
drawn again when the person changes the portal's colours. The tiles are wells; Show as a table is Clear glass; each
event is a panel of rows. How people paid (owners) is a bar for the chosen event and one for every event, each part in
its colour with the still unpaid striped in coral, and a table beside it with each way's sign-ups, share in words ("67%",
worked out on the server and adding up to 100) and dollars. The returning athletes' number is a well, and Download the
numbers (the CSV, as before) is Clear glass. Staff see neither part, as before. Activity (owners): the filters are
filled selects, each day's rows a panel, the sentence over who did it (ink 2) and when (ink 3), and Show older Clear glass.
Nothing else behaves differently. What was applied, left out or done differently:
[design/0.6/applied/step-34.md](design/0.6/applied/step-34.md).

### Step 36: the form error line, and reduced transparency

Step 36 closed 0.6 and changed two things in the portal, both found by its walk of the coverage map
([design/0.6/coverage.md](design/0.6/coverage.md)). No screen changed its shape or its words.

The error line at the top of a form (sign-in's, and every `.pt-form`'s) has its words leaned toward the ink,
`color-mix(in oklab,var(--err) 85%,var(--ink))`, on the same 14% tint of `--err`. In `--err` itself they came to 4.26:1
on sign-in's raised card in Sunrise, under the 4.5:1 its words need; leaned, they are at 4.99:1 there, and above 5.6:1
in the other three sets, as they were. No token changed ([look.md](look.md), "Contrast").

For a person who asks their device for less transparency, and in a browser with no `backdrop-filter`, glass goes to its
92% tint with no blur ([look.md](look.md), "Glass"). In the portal that answer did not reach four things, which kept
their blur: the status line and the Undo toast, a window's header, and the small button in a screen's header (Refresh,
on twelve screens). It came before the first three's rules in `admin.css`, and named a less exact selector than the
button's, and so lost; it now comes after them and names each. Editor Mode's help bar had no answer, and has one
(`editor.css`). Nothing looks different to anyone else, and no screenshot changed for it.

### Step 37: finishing 0.6

**Every question is the kit's alert.** The 16 questions the portal still asked in the browser's own box now ask in the
kit's alert: the question as its title, what will happen in a line under it, Cancel first and with the focus, the action
last as a Ledge, as Remove's and Stop's are (never a second Sun). Escape is Cancel, focus goes back to the button that
asked, and leaving the screen closes it. The words and what each does are the same. They are drawn once, by
`SCDOM.ask(question, yes)` in `dom.js`, which Stop on an email, Delete on a draft and hiding or deleting a photo in use
now go through too. `test/portal-files.test.js` fails on any `confirm(`, `alert(` or `prompt(` call in `public/`.

| Where | Asks | Action |
|---|---|---|
| A sign-up | Undo check-in for everyone on this sign-up? | Undo all |
| A sign-up's payment, paid online | Save the change anyway? (then the change's own question) | Save it anyway |
| A sign-up's payment | Mark this sign-up unpaid? · Mark $40.00 as refunded? · Mark this sign-up comp? | Mark unpaid · Mark refunded · Mark comp |
| A sign-up, and Payments | Mark this PayPal payment as dealt with? · Mark this bitcoin payment as dealt with? (Payments only) | Mark as dealt with |
| A sign-up, its receipt and a payment to check, paid online (step 50) | Refund through PayPal? (all of it or a part, who it goes to, that it cannot be undone) | Hold to refund $40: the one place with an alert and a hold |
| Payments, held (a screen reader's click asks) | Mark $40.00 paid by Cash? · Record a refund of $40.00? | Mark paid · Record the refund |
| Today | Email 3 waiting passes now? | Email now |
| Waitlist | Email 2 people a link to sign up for …? | Offer a spot |
| Results | Put 12 results of … on the site? · Take the results of … off the site? | Publish · Take them down |
| Results | Remove … from Pushups? · Make … the Pushups record? | Remove · Set the record |
| Photos and video | Delete this photo? · Delete every unfinished upload? | Delete |
| Team | Give … a new temporary password? · Make … an owner? (or staff) · Deactivate …? · Re-activate …? | Reset password · Make owner (Make staff) · Deactivate · Re-activate |

**Today's next event** says where it is and how much of its crew is confirmed ("Today", above). **Numbers on a phone**
is one calm column ("Numbers", below). **An event's count tiles** are level: "Sign-ups unpaid" took a margin meant for a
sign-up's own Owes box, and so started lower and stood shorter than the tile beside it, on a phone and a computer.
**Refresh** is the kit's Clear glass, 40 px tall with a 44 px touch, and Find a person is 44 px tall. **The chosen place** in
the phone's bar has a short coral line under its word.

### Step 40: flyers

**An event's Photos part** begins with **Flyers (up to 3)**, a panel of its own above the photos ([media.md](media.md), "Flyers").
Owners and staff can:

- **Upload a flyer**: a picture from the phone, through the same uploader. It joins the flyers, hidden, once it is up. A PDF
  is refused with what to do instead;
- write **What the flyer says** (its alt text; Show on the site asks for it first), and show or hide it;
- **Use as a flyer** on a photo already on the event. With three it reads "Three flyers already" and is off;
- move a flyer **up** and **down**. The first is the one on the event's card;
- **Not a flyer**: it goes back to the event's photos, shown or hidden as it was;
- **Delete** it, by the photos' own rule (owners any; staff their own upload that has never been shown).

A flyer is not among the event's photos below, and a photo moved up or down there leaves the flyers alone. A photo moved to
another event stops being a flyer, and the message says so. In Photos and video a flyer is marked "Flyer 1", and one that has
a place in the gallery's order says that the gallery leaves it out.

**Today** has "No flyer yet" for each open event in the next 30 days with none on the site ("Today", above). **The help** has
"How do I put a flyer on an event?", which also says that a PDF is not taken, and that what is shown from a preview of the
site is on the live site too.

**Before 0018 is applied** the flyer actions answer 503 `flyers_not_ready`, "Flyers aren't ready yet.", Today has no flyer
row, and everything else works. Aqua applied it before step 40 merged.

### Step 41: the winners' episode

**An event's Results part** ends with **The winners' episode**: the episode's title (up to 120 characters), its link, Save
episode and, once there is one, Remove (which asks first). A line above says where it shows: on the results board, beside each
winner's name and in the home page's Podcast section, now, or once the event is on the site and its results are published.
Owners and staff, on a phone and a computer.

- **The link** is from YouTube, Spotify, Apple Podcasts or Buzzsprout, `https` only (`public/shared/podcast.js`, the same rule
  in the browser and on the server). Its tracking part is taken off as it is pasted or saved, and a line says so. Only a
  YouTube video's `v` is kept, so an Apple Podcasts episode, which its link names after the `?`, becomes the show's page, and
  the line says that instead: use the episode's Spotify, YouTube or Buzzsprout link.
- **It changes nothing else of the event**: a phone with Details open is not told that they changed.
- **Activity** says who saved or removed the winners' episode, and for which event, with no title and no link.
- **The help** has "How do I add the winners' podcast episode?". It also says that an episode saved from a preview of the site
  on a listed event is on the live site too.

**Before 0019 is applied** saving answers 503 `episodes_not_ready`, "The winners' episode isn't ready yet.", and everything
else works. Aqua applied it before step 41 merged.

## The page and its files (step 20)

- **The page.** `/admin` and `/admin/` are drawn by `api/page.js` (`p=admin`) from `site/templates/admin.html`, the old
  `public/admin/index.html`, with no site document and no database read: only the deployment's id is added to its
  scripts and stylesheets, and the CDN keeps it under the tag `admin`. See "The portal's page" in
  [caching.md](caching.md). `/admin/index.html` answers 308 to `/admin/`.
- **The look (step 28).** First in `<head>`, before the stylesheets, `/admin/set.js` (classic and synchronous): it reads
  the person's portal colours from the browser and, for any set but Dusk, writes the set's stylesheet with
  `document.write`, so the first paint is in that set. Then the fonts, `/look.css` (the 0.6 kit, [look.md](look.md)),
  `/admin/kit.css` (from step 45, the kit's parts only the portal draws), `/ui.css`, `admin.css` and `editor.css`; `/look.js` (`window.SCLOOK`) is deferred, before `admin.js`. `admin.css`
  opens with Dusk's tokens as `:where(:root)`, so a set's file wins in any order, and sets the portal's stronger glass
  tint (`--glass-p`). **Portal colours** (More, owners and staff): the four sets as one radio group with their swatches
  and lines, "This changes how the portal looks on this browser only. The site keeps its own colours." The choice is
  `localStorage` `sc-portal-set`, read in a `try`; nothing goes to the server, and a refused or unknown value is Dusk.
  The portal never follows the site's set, and Editor Mode's preview shows the site in the site's own set.
- **What the page loads.** The shared modules (`/shared/rules.js`, `/shared/rich.js`, from step 38 `/shared/photos.js`,
  from step 39 `/shared/social.js`, from step 41 `/shared/podcast.js`), then `api.js`,
  `admin/api.js`, `entrants.js`, `dom.js`, `portal.js`, `portal-today.js` (from step 23, in place of
  `portal-overview.js`) and `admin.js`: what the sign-in screen and Today need.
- **The other screens on demand.** `media.js`, `portal-overview.js` (Events, Payments and How the site is set up, from
  step 23), `portal-email.js`, `portal-event.js`, `portal-details.js`, `portal-results.js`, `portal-media.js`,
  `portal-team.js` and `portal-help.js`, and from step 24 the door screen's `door-core.js`, `portal-door.js` and
  `portal-walkup.js` (`SCREEN_FILES` in `admin.js`) load:
  - while idle, once Today has been drawn (`requestIdleCallback`, or 200 ms later where there is none), so a tap
    on an event usually finds them there;
  - at once when the address names another screen (a deep link, a reload on `#event/jun15`, a bookmark), without
    drawing Today first;
  - Payments' own two, `payments.js` and `payments.css` (step 49, `PAY_FILES`), are not among them: they load the first
    time an owner opens Payments, and never for staff;
  - otherwise the first time a screen needs them. Until they have run, the screen says "Opening…"; if one fails, "This
    screen could not open. Check the connection and try again." with **Try again**, which gets the focus. Try again
    fetches only the files that failed. A file is never fetched twice once it has run, and two taps share one load.
  - The QR decoder (`public/admin/vendor/qr/`, step 24) loads only the first time Scan a pass is pressed in a browser
    without a `BarcodeDetector` for QR codes, never with the page or the door screen.
  - Editor Mode's eleven files still load the first time `#editor` opens (step 17, [editor.md](editor.md)). The help
    (`#help`) also needs `help.js`, one of them: it loads with the help, once.
- **Kept by key.** The sign-ups list keeps each row by its sign-up's id, Today each row by its id and Events each row
  by its event: a refresh draws again only a row whose data changed (or the open sign-up, which is always drawn
  again from its kept words and panels); the others stay the same nodes, with their focus. `SCDOM.place` in `dom.js`
  puts the rows in order without touching the ones already in place.

## Routes

All under `/api/admin/`, JSON in and out, errors in the public routes' shape `{ error: { code, message, field } }`,
and every answer `Cache-Control: no-store`.

From step 19 a change visitors would see in `/api/results` or `/api/media` also deletes that answer's tag, `results` or
`media`, from Vercel's CDN, once it is saved (`purgeTag`, see "Results and photos on the CDN" in
[caching.md](caching.md)): `results/save` and `results/remove` on an event whose results are published,
`results/publish` when it changed anything, `record/set`, `claims/assign`; `media/update` for an item shown, hidden or
edited while shown, `media/place`, `media/feature`, `media/delete`; and `event/update` when the name, date, slug,
status or challenges changed (both tags). A clear that fails is logged as a code and changes nothing in the answer.

| Route | Who | What |
|---|---|---|
| `POST login` | anyone | `{ email, password }`. Sets the cookies. Answers `{ me }` with name, email, role and `must_change_password` |
| `POST logout` | signed in | Ends this session at Supabase and clears both cookies |
| `GET me` | signed in | `{ me }` |
| `POST password` | signed in | `{ current, new }`. Clears `must_change_password` and signs every other session out |
| `GET today` | owner, staff | Step 23: everything Today shows, in one answer: `{ today, rows, next, unchecked, new_messages }`, and `email_on` for owners. `rows` are codes and numbers only (`lib/admin/today.js` says which, in what order and for whom), `next` the next event with `days`, `going`, `spots_left`, `capacity`, `volunteers` and from step 37 `venue`, `city` and `crew` (`{ confirmed, needed }`, null without both; each null, and nothing unchecked, where it cannot be read), and `unchecked` the sources that could not be read. Each source is read on its own; one that fails leaves its rows out and is logged as a code. From step 25 the waitlists too (`admin_waitlist_today`, 0015): before 0015 there is no such row and nothing unchecked. From step 26 the rows `mine`, `bookings` and `volunteers` (`admin_messages_today`, 0016, for the one asking; `inbox` in `unchecked` when it fails): before 0016 there are no such rows and nothing unchecked. From step 48 `now`, the minutes after midnight in New York, and `band`, `{ event, job }`: today's own event with its times and numbers (`going`, `in`, `unsigned`, and for owners `taken_cents`) or null, and the next job (`{ kind, count, challenge?, also?, event }`) or null; `band` null when it cannot be read |
| `GET timeline` | owner, staff | Step 48: what Events' line adds to `GET overview`, as `{ next, past }`. `next`: the next event's `slug`, `sunset_time`, and what is ready: `page`, `flyer` (null when it cannot be told), `crew: { confirmed, needed }`, and for owners `reminder` (when an email to everyone went in its last seven days, or null). `past`, by slug: `winners` (names), `came` (null when nobody was checked in) and `results` (how many people they name) |
| `GET search` | owner, staff | Step 23: the words in the `x-search` header (URI-encoded, 2 to 80 characters), never in the address (400 `search_in_address`; 400 `too_short`, `too_long`, `invalid`). `{ people, messages, events }`, each `{ total, more, items }`, at most 10 items each, each with the portal address it opens (`open`). From step 25 (0015) also `waitlist` (`{ id, name, state, joined_at, event, open }`, opening the event's Waitlist), and each person `has_note`, found by every word of the note too. From step 26 (0016) a message is found by every word of a reply the team sent to it too. Never logged or audited: the log has the counts. 503 `search_not_ready` until 0013 is applied |
| `GET overview` | owner, staff | Every event (drafts and past included) with status, date, capacity, sign-ups, people going (adults, youth), unpaid sign-ups and what they owe in cents, volunteers and new messages, and from step 8 `updated_at`, `results` (how many), `results_published_at`, `open_claims` and `date_passed` (open or closed after its date), and from step 9 `media` (how many items); also whether email is on, `pass_emails: { waiting, test_addresses, undeliverable }`, `paypal: { configured, env, webhook, links_in_email }`, `media: { configured }` and, for owners only, `payment_flags` (the flagged PayPal payments nobody has dealt with, or null if they could not be read) |
| `GET messages` | owner, staff | Newest first, 50 at a time: `{ messages, next, counts }`. Pass `next` back as `?before=` for the following 50. A claim carries `claim: { result_id, challenge, challenge_name, value, shown }`. From step 15 every message carries `answers` (its saved answers, `[]` for none). From step 23 `?kind=` (`contact`, `privacy`, `booking`, `volunteer`, `claim`) and `?status=` (`new`, `read`, `done`) filter it in the database (400 `invalid` for another value), and `counts` is `{ all: { total, new }, <kind>: { total, new } }`. Before 0013 is applied: the whole list as before with `counts` null, and 503 `filters_not_ready` when a filter is asked for. From step 26 `?mine=1` (400 `invalid` for another value) lists the messages handed to the one asking and not done (`admin_list_messages_v2`, 0016), `counts` gains `mine: { total, new }`, and each message carries `assigned` (`{ to, by, at }` with `to` and `by` as `{ id, name }`, or null), `stage` and `booked` (a booking request), `volunteer_state` (a volunteer offer), `replies` (the thread: `{ id, at, by, subject, body, email: { status, reason } }`, oldest first) and `reply_subject`. Before 0016: as step 23 answers it, without them, and 503 `not_ready` for `?mine=1` |
| `POST messages/status` | owner, staff | `{ id, status }` with `new`, `read` or `done` |
| `POST message/reply` | owner, staff | Step 26: `{ id, request_id, subject, body }`. One email to that message's address only (never a claim, 409 `no_reply`), plain text of 1 to 5,000 characters, signed with the sender's name: `{ ok, replayed, status, reason, message }` with the thread. 409 `email_off` with email off, and nothing saved. A body of up to 64 KB |
| `POST message/assign` | owner, staff | Step 26: `{ id, to }`, `to` a teammate's id (yourself: Take it) or null (Nobody): `{ ok, changed, message }`. 404 `not_found` for someone not on the team. Nobody is emailed |
| `POST message/stage` | owner, staff | Step 26: `{ id, stage, day, start, price }` on a booking request: `new`, `talking`, `booked` (with `day` YYYY-MM-DD, `start` HH:MM, an hour long, and an optional `price` in dollars, kept in cents) or `not_booked`: `{ ok, changed, message }`. 409 `not_a_booking` |
| `POST message/volunteer` | owner, staff | Step 26: `{ id, state }` on a volunteer offer: `offered`, `confirmed` or `not_needed`: `{ ok, changed, message }`. 409 `not_a_volunteer` |
| `GET teammates` | owner, staff | Step 26: the active team for Hand to: `{ team: [{ id, name, role }], me }` |
| `GET bookings` | owner, staff | Step 26: the booking requests at Booked: `{ upcoming, past, past_count }`, those still to come soonest first, then the latest 50 past ones, latest first |
| `GET volunteers?event=` | owner, staff | Step 26: every volunteer offer on the event, by role in the site's order: `{ event, roles: [{ id, name, need, gone, counts, offers }], counts: { offers, confirmed }, email: { configured } }` |
| `GET numbers` | owner, staff | Step 27: `?event=<slug>` (none: the next event) and `?compare=<slug>,<slug>` (at most three past events; 400 `invalid`). `{ today, events, signups: { chosen, compare }, owner }`: each event's numbers, and the chosen event's sign-ups per day with the total so far, walk-ups left out. Owners also get `payments` (`{ events, all }`, counts and cents by kind and method) and `returning` (`{ people, list }`); staff's answer has neither key. 404 `not_found` for an event not there. 503 `not_ready` before 0017 |
| `GET numbers/export` | owner | Step 27: the same query, as a CSV download (`sunset-circuit-numbers-<date>.csv`) with no name in it. One `numbers_export` audit row first, with the event and counts |
| `GET activity` | owner | Step 27: `?staff=<id>`, `?event=<slug>`, `?kind=<kind>` and `?before=<at>~<id>` (the answer's `next`). `{ rows, next, staff, events }`, 50 rows newest first, each `{ id, at, action, staff_id, who, target_name, event_slug, event_name, details }`, the details numbers and codes only. 400 `invalid` for a value not in the lists. 503 `not_ready` before 0017 |
| `GET staff` | owner | The team: name, email, role, active, `must_change_password`, last seen |
| `POST staff` | owner | `{ name, email, role }`. Answers a temporary password once. An address that already has an account (someone deactivated, or an Auth user with no staff row) is re-activated or reused with a new temporary password instead of failing |
| `POST staff/reset` | owner | `{ id }`. A new temporary password, answered once. Not for yourself: use `POST password` |
| `POST staff/update` | owner | `{ id, name, role, active }`. Deactivating ends their sessions at once; re-activating answers a temporary password once |
| `GET event?slug=` | owner, staff | One event, drafts and past ones included: `{ today, event, totals, registrations, email: { configured }, paypal: { configured, env } }`, every sign-up with its people, `pass_email` (how its latest pass email went) and `paypal` (null, or `{ paid_online, payments, flags }`). From step 8 `event` holds every field, `updated_at` and `can_delete`, and the answer a short `results` summary; from step 9 also `media` (how many items), and `can_delete` is false while the event has any. From step 15 each sign-up also has `answers`, `form_version` and `waiver` (`{ id, version }`, or null before step 15), and each person `answers`. From step 24 each sign-up has `walk_up`, and from step 25 `team_note`, `team_note_by` and `team_note_at`, and the answer `waitlist` (its counts, or null before 0015) |
| `POST event/create` | owner | `{ slug, name, event_date, ... }`: any of the event's fields. Always a draft. Answers `{ event }`. 409 `slug_taken` |
| `POST event/update` | owner | `{ slug, updated_at, ...changed }`: only the fields that changed, with the `updated_at` it loaded. Answers `{ event, warnings }`, or 409 `changed_elsewhere` with `event` as it is now and nothing saved |
| `POST event/delete` | owner | `{ slug }`. Only a draft with no sign-ups, messages, emails or results (409 `in_use`) |
| `GET results?event=` | owner, staff | The Results screen: the event's challenges in its order, each with its results best first (place, points, the shown value, who entered or changed it and when), its record and the record offer; open claims; the four records; and name suggestions (checked-in entrants as first name and last initial, and names on the event's other challenges, never a full name) |
| `POST results/save` | owner, staff | `{ event, challenge, id, name, value, request_id }`. No `id` adds (idempotent on `request_id`); an `id` changes that result. From the event's date on (409 `not_yet`) |
| `POST results/remove` | owner, staff | `{ id }`. Its open claims are closed; a record made from it stays |
| `POST results/publish` | owner, staff | `{ event, published }`. Publishing: anyone on the team. Taking down (`published: false`): owners only (403) |
| `POST results/episode` | owner, staff | Step 41: `{ event, episode }`, `episode` `{ title, url }` or null to remove it. Answers `{ results }`, the event's results screen again. 400 `invalid_episode` naming the field (`title` or `url`), 404 `not_found`, 503 `episodes_not_ready` before 0019 |
| `POST record/set` | owner, staff | `{ result_id }`: make a result the record (anyone on the team). `{ challenge, name, value, date }`: by hand (owners only, 403) |
| `POST claims/assign` | owner, staff | `{ id }` of a claim: names the result, marks the claim done and every other open claim on that result done |
| `POST claims/dismiss` | owner, staff | `{ id }`: marks the claim done and changes nothing else |
| `POST checkin` | owner, staff | `{ registration_id, entrant_ids, checked_in }`. Leave `entrant_ids` out for everyone on the sign-up. `checked_in: false` undoes |
| `POST payment` | owner, staff | `{ registration_id, status, method, note }`. `comp` and `refunded`, and any change to a comp or refunded sign-up, are owner only, and so is any change to a sign-up PayPal marked paid (403 `payment_online`) |
| `GET payments` | owner | Step 49: `?method=&event=&when=&before=`, the payments record 50 at a time with its total and its parts by way of paying, or `?unpaid=1`, who a payment can be recorded for. 503 `payments_not_ready` until 0020 is applied. The shapes of these three are in [payments.md](payments.md), "The routes" |
| `GET payments/entry?id=` | owner | Step 49: one sign-up's receipt, by any of its entries |
| `GET payments/export` | owner | Step 49: the CSV of what the same filters leave, with an audit row `payments_export` first |
| `GET payments/guide?name=` | owner | Step 52: `paypal` or `bitcoin`, the guide the two cards on Payments open: `{ title, blocks }`, from the repository's own docs (`lib/admin/guides.js`). 404 for any other |
| `POST payments/resolve` | owner | `{ id }` of a flagged PayPal payment: it has been dealt with in PayPal. From step 51 `{ id, service: 'bitcoin' }` for a bitcoin one. Answers `{ changed, payment_flags }` |
| `POST bitcoin/code` | owner, staff | Step 51: `{ registration_id, make, have }`. The sign-up's Bitcoin invoice and its codes, to show on the screen: made with `make: true`, else how it stands, with the codes only when `have` is not what it is now. Answers `{ invoice }`, or null. 409 `not_payable`; 503 `bitcoin_off`, or `bitcoin_not_ready` until 0021 is applied; 502 when the service cannot be reached |
| `POST bitcoin/check` | owner | Step 51: asks the Bitcoin service whether it answers and takes the key, and reads every open invoice again. Six an hour for the team. Answers `{ checked_at, state, lines, caught }` |
| `POST payments/refund` | owner | Step 50: `{ id, refunded_cents, amount_cents, only_ask }`: sends money back through PayPal. `refunded_cents` is how much had gone back when the owner looked; `amount_cents` only for a part; `only_ask` asks how the one on its way stands and sends nothing. `{ outcome, amount_cents, refunded_cents, of_cents }`, `outcome` being `refunded`, `part` or `pending`. 400 `invalid`, 404 `not_found`, 409 `refund_changed`, `refund_refused`, `refund_failed`, `refund_by_hand`, `not_refundable` or `other_environment`, 502 `paypal_unavailable` or `paypal_keys`, 503 `paypal_off` or `refund_not_saved` ([paypal.md](paypal.md), "Refunds") |
| `POST payments/check` | owner | Step 50: asks PayPal whether it takes the keys and how its webhook is set up. `{ checked_at, state, address, lines }`: a code for each line, never a value. 429 after 6 in an hour ([paypal.md](paypal.md), "Is PayPal ready?") |
| `GET walkup?event=` | owner, staff | Step 24: what Add a walk-up asks, as the public sign-up asks it: `{ ready, today, event, site_version, questions, waiver, consent }`: the event's name, fees and status, the live site version's number, its sign-up questions for the event, its waiver word for word with its sha256 (the public form's `waiverOf`), and the consent lines' words. `ready` is false until 0014 is applied |
| `POST walkup` | owner, staff | Step 24: one walk-up, `{ request_id, event, site_version, people: [{ name, division, answers }], email, phone, news_opt_in, answers, waiver_agreed, guardian_confirmed, waiver_name, photo_permission, paid, check_in }`, read by the public form's own rules (`lib/admin/walkups.js`, `validateSignup`) against the questions of the site version it names, and saved by `admin_add_walk_up` (0014): 201 `{ ok, replayed: false, pass_code, registration, totals, email }`, 200 the same with `replayed: true` for a repeated `request_id`. The price comes from the event row, never the body. 409 `event_full`, `event_not_open`, `form_changed`, `request_conflict`; 503 `walkups_not_ready` until 0014 is applied. A body of up to 32 KB |
| `GET waitlist?event=` | owner, staff | Step 25: an event's waitlist, first joined first: `{ event, counts, entries, email: { configured } }`. `counts` is `{ entries, waiting, offered, signed_up, people_waiting, capacity, going, spots_free }`; each entry has its name, email, phone, adults and youth, the news opt-in, when it joined, its `state` (`waiting`, `offered`, `signed_up`), when and by whom a spot was offered and how many times, when it signed up with its pass code, and how its latest offer email went. 503 `waitlist_not_ready` until 0015 is applied |
| `POST waitlist/offer` | owner, staff | Step 25: `{ event, ids }`, 1 to 20 entries of that event. Marks each offered a spot (when, by whom; an entry signed up already is skipped), then emails each the link to sign up for that event, one every 250 ms: `{ offered, skipped, emails: { sent, skipped, failed }, email, waitlist }`. With email off each is still marked, and its email recorded as not sent. 404 `not_found` for an entry not on the event |
| `POST waitlist/remove` | owner, staff | Step 25: `{ id }`. The entry leaves the list; `POST waitlist/restore` with the same `{ id }` puts it back as it was for 10 minutes, after which it is deleted for good |
| `POST waitlist/restore` | owner, staff | Step 25: `{ id }`: Undo. 404 `not_found` after the 10 minutes |
| `GET waitlist/export?event=` | owner | Step 25: the waitlist alone as a CSV download (`sunset-circuit-<slug>-waitlist-<date>.csv`), apart from the entrants' export. One `waitlist_export` audit row with a count |
| `POST registration/note` | owner, staff | Step 25: `{ registration_id, note }`. Writes, changes or (empty) removes the team's note, at most 500 characters (400 `note_too_long`): `{ changed, registration, totals }`, the sign-up with `team_note`, `team_note_by` (a name) and `team_note_at`. 503 `notes_not_ready` until 0015 is applied |
| `GET pass?code=` | owner, staff | Step 24: which event a pass code is for, when the door screen reads a code that is not on its list: `{ event: { slug, name, event_date } }`, or 404 "No sign-up has this pass code." Only a code of the site's shape is looked up, and nothing about the sign-up is answered |
| `POST registration/update` | owner | `{ registration_id, contact_email, contact_phone, people: [{ id, name }] }` |
| `POST registration/remove` | owner | `{ registration_id, reason, payment_status }`. Deletes the sign-up and its people; its places are free at once |
| `GET export?event=` | owner | The event's entrants as a CSV download, one row per person. From step 15 with "Waiver version" and a column per question, from step 24 "Walk-up", and from step 25 "Team note" last |
| `GET waiver?id=` | owner, staff | Step 15: one waiver wording a sign-up accepted, `{ waiver: { id, title, text, full, first_used_at } }`, word for word. 400 `invalid`, 404 `not_found` |
| `GET emails` | owner | The email history, newest first, 50 at a time: `{ emails, next, unfinished, email }`. Optional `?event=`, `?kind=` (`event_message`, `pass`, `team_notice`, `test`) and `?before=` |
| `GET email?id=` | owner | One email with its subject, body and every recipient's address, status, reason and time |
| `POST email/preview` | owner | `{ event, audience, registration_ids, subject, body, include_pass }`. From step 26 `audience` may also be `volunteers_confirmed` or `volunteers` (the event's volunteers, confirmed or every offer; no pass). Saves nothing. Answers how many emails and sign-ups, the test addresses left out, the text as the first recipient gets it, the daily count and whether email is on |
| `POST email/test` | owner | The same, plus `request_id`. One email to the signed-in owner's own address, with "Test:" before the subject |
| `POST email/send` | owner | The same, plus `request_id` and `expected_count`. Saves the message and queues one recipient per address: `{ id, replayed, counts }` |
| `POST email/continue` | owner | `{ id }`. Sends the next batch: `{ batch, email, left, busy_elsewhere }` |
| `POST email/stop` | owner | `{ id }`. Everyone still queued is marked not sent, `stopped`. Works with email off |
| `POST email/retry` | owner | `{ id }`. Puts the failures that may yet work back in the queue; Continue sends them |
| `POST passes/send` | owner | `{ event, after }`, both optional. Sends the next batch of waiting pass emails: `{ batch, after, left, pass_emails }` |
| `POST pass/resend` | owner, staff | `{ registration_id, request_id }`. One sign-up's pass, to its address now |
| `GET media?event=` | owner, staff | An event's Photos part, or without `event` Photos and video (the Media tab before step 23): `{ event, items, places, storage, unfinished, events, permission, media: { configured }, limits }`. Each item has its words, places, files, who uploaded and changed it, and `can_delete` for the person asking; from step 13 also `on_site: { published, draft }`, where the live version and the draft of the site document use it, in words (empty lists when the document could not be read) |
| `POST media/upload` | owner, staff | `{ request_id, event, kind, width, height, duration, files: [{ role, type, size }] }`. A hidden `uploading` row and `uploads: [{ role, url, type, size, valid_until }]`, one presigned PUT per file. 503 `media_off`, 409 `storage_full` |
| `POST media/confirm` | owner, staff | `{ id }`. Checks both files with `head()`; 409 `upload_incomplete` with `problem`, or the row ready and hidden |
| `POST media/update` | owner, staff | `{ id, ...changed }`: any of `caption`, `alt`, `note`, `date_label`, `credit`, `focus`, `visible`, `event`. 409 `alt_required`, `caption_required`, `not_ready`. From step 13 a change to an item the published site document uses clears the tag `site` (a failed purge is logged and the change stands) |
| `POST media/place` | owner, staff | `{ list, event, ids }`: `event` (exactly that event's ready items, 409 `list_changed`), `gallery`, `home` (at most four photos, 409 `photos_only`), or from step 40 `flyers` (`event`'s, at most three, the rest stop being flyers; 409 `photos_only`, 409 `event_only`, and 503 `flyers_not_ready` before 0018) |
| `POST media/feature` | owner, staff | `{ id, feature }`: `reel`, `drone` or null. Ready videos only (409 `videos_only`) |
| `POST media/delete` | owner, staff | `{ id }`. Owners anything; staff only their own upload that has never been shown (403). Blob first, then the row; 502 `storage_unavailable` leaves the row. From step 13 deleting an item the published site document uses clears the tag `site` |
| `POST media/clear` | owner | Deletes the uploads unfinished for more than 24 hours, files first |
| `GET site` | owner, staff | The site document: `{ draft, published, versions, spec, default, publish_here }`. The draft and the published version with their documents, the last 50 versions without, the spec the editor follows, the default document, and false on a preview. From step 12 each version also has `changed_keys` (from its audit row, or null), and from step 13 `first_version` (true when there was no live version to compare it with). Every document is upgraded to the current schema first |
| `GET site/version?id=` | owner, staff | One version with its document: `{ version }` |
| `POST site/draft` | owner, staff | `{ doc, updated_at, note }`, a body of up to 272 KB. The document is upgraded and checked first: 400 `invalid_document` with `errors` (every one) and nothing saved. `updated_at` is the draft's as loaded, or null when there was none; 409 `changed_elsewhere` with `draft` otherwise. Answers `{ created, draft }` |
| `POST site/publish` | owner, staff | `{ id, updated_at }`. Checked again, published (the old published version archived), and the tag `site` cleared: `{ published, previous, cache: 'cleared' or 'not_cleared' }`. 409 `publish_on_live_site` on a preview, `changed_elsewhere` for a stale `updated_at` |
| `POST site/discard` | owner, staff | `{ id, updated_at }`. The draft is archived, not deleted: `{ discarded }` |
| `POST site/restore` | owner, staff | `{ id }` of any version. A new draft with its document: `{ draft }`. 409 `draft_exists` while there is a draft |
| `POST site/preview-link` | owner, staff | `{ id, kind, page }`: `kind` `frame` (2 hours, the Editor's own pane) or `share` (24 hours), `page` `home` (the default), `gallery` or `pay`. `{ url, expires_at }`, the version's preview address on this site. 404 `not_found`, 503 `preview_off` without `SUPABASE_SECRET_KEY`. One `site_preview_link` audit row |
| `GET site/state` | owner, staff | Step 16: where the draft and the live version stand, for Editor Mode's check every 30 seconds: `{ draft, published, discarded }` with numbers, times and names (and `*_by_you`), no documents. `no-store` |
| `POST site/check-links` | owner, staff | Step 16: `{ urls }`, 1 to 40 distinct `https://` addresses. `{ results: [{ url, state, status }] }` (`ok`, `not_found`, `server_error`, `no_such_site`, `could_not_check`). 400 `not_https`, `too_many`; 429 after 10 calls in 10 minutes per staff member. Keeps nothing, no audit row (see "The link check" in [editor.md](editor.md)) |
| `GET site/media` | owner, staff | Editor Mode's photo picker: `{ photos, videos, showing: { home, reel, drone, gallery }, media: { configured } }`. The ready, shown photos (`id`, `kind`, `visible`, `thumb_url`, `url`, `caption`, `alt`, `event_name`, `event_date`) and from step 13 the ready, shown videos (the same, with `url` null), for the library sections, what the four home places, the reel and the drone slot show, and how many items the gallery shows. Nothing about who uploaded or changed an item |

The dispatcher checks, in this order: the route (404, or 405 with `Allow`); for a POST, that it comes from this
site and is JSON (403 `cross_origin`, 415 `not_json`) before anything is read; the session (401 `signed_out`, or 503
when Auth cannot be reached); the staff row (missing or inactive is 401 `signed_out`); `must_change_password` (403
`password_change_required` on everything but `me`, `password` and `logout`); the role (403 `forbidden`). A POST must
carry an `Origin` that matches the site, or `Sec-Fetch-Site: same-origin` when Origin is missing.

Roles: `staff` do the day-of work and see everything: they check people in, mark sign-ups paid or unpaid, enter,
change, remove and publish results, make a result the record and deal with claims. Team changes, adding, editing and
deleting events, corrections, removals, comp and refunded, exports, emailing entrants, the waiting passes, the email
history, taking results down and setting a record by hand are for `owner` only; anyone on the team may email one
sign-up its pass again. From step 25 owners and staff both see the waitlist, offer spots, remove and restore entries,
and write a sign-up's team note; exporting the waitlist and making a new event from an earlier one are for owners.
From step 27 owners and staff both see Numbers; how people paid, the returning athletes, the CSV and Activity are for
owners. From step 9 staff also upload photos and videos, write their words, show and hide them, set
every place and slot, and delete their own uploads that have never been shown; owners delete any item and clear
unfinished uploads. From step 11 owners and staff both save, publish, discard and restore versions of the site
document, and from step 12 both use Editor Mode and make preview links. An owner cannot demote,
deactivate or reset themself, at least one active owner always remains, and nobody is ever deleted.

## Entrants, payments and check-in

The event screen is `/admin/#event/<slug>`, reached from Events, Today's next event or a search (from step 23; from an
event's card on the overview before), so a reload stays on it.

- `GET event` answers, per sign-up: `id`, `pass_code`, `signed_up_at`, `contact_email`, `contact_phone`, `news_opt_in`,
  `photo_permission`, `privacy_note`, `waiver_name`, `total_cents`, `payment_status`, `payment_method`,
  `payment_note`, `paid_at`, `paid_by` (a name) and `people` in sign-up order, each with `id`, `name`, `division`,
  `checked_in_at` and `checked_in_by` (a name), and from step 15 the sign-up's `answers`, `form_version` and `waiver`,
  and each person's `answers`. `totals`: registrations, people, adults, youth, checked_in,
  unpaid_registrations, owed_cents, capacity, spots_left.
- Every change answers `{ changed, registration, totals }`: the sign-up as saved and the event's numbers. For a
  check-in `changed` is how many people changed; otherwise true or false. A change that changes nothing adds no
  audit row.
- Payments are marked by hand for the sign-up's whole total; there are no part payments. Free and hosted sign-ups
  are `free` and refuse every payment change (409 `payment_free`). `paid` needs a method: cash, card, paypal, venmo,
  zelle, bitcoin or other (400 `method_required`), takes an optional note of at most 200 characters, and records
  when and who; changing a paid sign-up's method keeps the first time. Only `paid` takes a method and `unpaid` takes
  no note. Back to `unpaid` clears the method, the note, the time and who. `comp` and `refunded` are owner only (403
  `forbidden`), and so is any change to a sign-up that is already comp or refunded. Refunded comes only from paid
  (409 `not_paid`) and keeps the method and the time.
- From step 7 a sign-up can also be paid online, and PayPal marks it: `paid`, method `paypal`, `paid_at` the capture
  time, `paid_by` null, the capture id in `payment_ref`. Only an owner can change such a sign-up's payment (403
  `payment_online` for staff), after the screen warns that this moves no money: "Refund $40 through PayPal" does (step 50). Marking `paypal` by hand, for a
  payment taken outside the site, stays open to staff. See "Paying online" in [paypal.md](paypal.md).
- **How this was paid** (step 49), under a sign-up's payment, for staff too: its entries in the payments record, in words
  and in order ("Taken at the door by Dana, 3:38 PM"), its refunds and what was undone included. `GET event` and
  `POST payment` give each sign-up its `entries`; without 0020 there are none, and nothing else changes. Every payment
  change writes the record in the same transaction ([payments.md](payments.md)).
- Check-in: `entrant_ids` left out means everyone on the sign-up; otherwise 1 to 8 of its people (409
  `people_changed` for anyone not on it). Checking in sets the time and who only for people not already in, so the
  first time stays; undoing clears both. It works whatever the payment status; the screen shows an unpaid sign-up's
  debt in a gold box with "Paid, check in" (press and hold the method, step 47) beside "Check in, still owes". In the payment
  form paid and refunded are holds too ("Hold to mark paid", "Hold to mark refunded"); unpaid and comp are pressed, and
  ask. A screen reader's click on a hold opens the alert with the same words ([look.md](look.md), "The hold"). Whoever is
  in has **In** stamped on their row once the server has said so; Undo takes it off.
- Corrections (owner): the contact email, the phone (empty removes it) and any of the people's names. Adult or youth,
  and adding or removing people, change the fee: a `division` key is refused (400 `people_fixed`) and the screen
  says to remove the sign-up and sign up again.
- Removal (owner): the reason is 1 to 200 characters. `payment_status` is the status the owner saw; if it has
  changed meanwhile nothing is removed (409 `payment_changed`). The sign-up and its people go in one transaction.
  The screen first asks for the last four characters of the pass code and, for a paid sign-up, says what was paid.
  The removal also deletes the sign-up's privacy-note message, if it sent one, and blanks its address in the email
  history (each email's status and time are kept). The audit row keeps the pass code, adult and youth counts, people
  checked in, total, payment status and method, the reason and how many messages and email addresses went: never
  names or contact details.
- Export (owner): `text/csv; charset=utf-8`, `Content-Disposition: attachment` named
  `sunset-circuit-<slug>-entrants-<New York date>.csv`, `Cache-Control: no-store`. UTF-8 with a byte-order mark,
  CRLF lines, one row per person: event, pass code, name, adult or youth, contact email, phone, payment status,
  method, sign-up total in dollars (on the sign-up's first row only, so the column adds up to the event's total),
  checked-in time in New York, photo permission, news opt-in, signed-up time in New
  York; from step 15 the waiver version, then one column per question asked on the event (see "Forms and the waiver
  (step 15)"); from step 24 "Walk-up" last (Yes for a sign-up added at the door), so every column before it stays where
  it was. A value starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe. The export is
  written to `audit_log` first; if that fails, no file leaves.
- A sign-up that is gone answers 404 `not_found`. Every change locks the sign-up's row, so of two phones at once the
  second waits, sees the first's result, changes nothing more, and both end with the same state.
- The screen never shows a change before the server confirms it. While one is on its way the sign-up is busy and no
  reload runs. A failure says so in plain words, the row shows what was last saved, and pressing again is safe.
  "Paid, check in" is two calls, payment first. The list reloads with Refresh, every 60 seconds and when the tab is
  looked at again (not while saving, nor while typing in a box in the list), keeping the search, the open sign-up,
  typed text, focus and the scroll position. From step 20 a reload draws again only the rows that changed, keyed by
  sign-up: with 300 sign-ups and one changed, 42 ms on the slow profile against 198 ms (see [perf.md](perf.md)).
  Times show in America/New_York.

## Event day at the door (step 24)

The door screen, `#event/<slug>/door`, is for checking people in at the door on a phone held in one hand. It opens from
**Check-in** on Today's next event and from **Open the door screen** on any event's Sign-ups, sits under Events (marked
in the bar) and keeps its event across a reload. `public/admin/portal-door.js` draws it, `public/admin/door-core.js`
(`SCDOORCORE`, pure and unit tested in `test/door-core.test.js`) holds its rules, and `public/admin/portal-walkup.js`
the walk-up form. It reads `GET event` and checks in through `POST checkin` and `POST payment`, as Sign-ups does; only
the walk-up and the pass lookup have routes of their own (above).

- **What it shows.** The event's name and day, three big numbers (checked in, still to come, walk-ups), the find box,
  **Scan a pass** and **Add a walk-up**. "Updated <time>" under the list; the list is read again every 30 seconds
  while the screen shows, unless something is on its way.
- **Find someone** finds as it is typed, with no request per letter: a whole pass code (with or without its dashes, in
  any case), its last four characters, or any person's name (capitals and accents ignored). Codes first, then names
  that start with what was typed, then names that hold it; at most eight. The box has the focus when the screen opens.
  "No one on the list matches…" says to check the spelling, try the last four, or add them as a walk-up.
- **A sign-up found** shows each person with **Check in** (one tap, and **Undo** after), and an unpaid sign-up what it
  owes, with **Paid, check in** in one tap per method (cash first) and **Check in, still owes**. The tap is the one
  exception to the hold: a queue is waiting, and Undo is beside it. **Mark paid**, for a sign-up whose people are all in,
  is held. A sign-up never shows anyone in before the server says so: then In is stamped on the row (step 47).
- **Scan a pass** asks for the camera (the back one on a phone) and reads a few frames a second until one holds a pass
  code of the site's shape: with `BarcodeDetector` where the browser has it for QR codes (Chrome on Android), and
  elsewhere with the vendored decoder, `public/admin/vendor/qr/` (the `qr` package's decoder as it was
  published, with its licences, `LICENSE` (Apache-2.0) and `LICENSE-MIT`), loaded the first time Scan is pressed. A
  code on the list opens its sign-up; a code for another event says "This pass is for the <event>." with a link to
  that event's door screen (`GET pass`); an unknown code says "No sign-up has this pass code." The camera stops when a
  sign-up opens, the screen is left, the phone is put away, or Stop is pressed. Where there is no camera, or it is
  not allowed, the screen says so, with "Type the name or the last four of the pass code instead.", and the find box
  takes the focus. The portal's CSP is unchanged: the decoder is a
  same-origin module (`script-src 'self'`), the camera's stream is a `srcObject`, which no CSP directive covers, and
  the frames are read from a canvas.
- **The queue.** A check-in made with no signal, or one that gets no answer or a 429, 502, 503 or 504, waits in a
  queue and is sent when the signal is back (or with **Send now**): "Waiting to send (2)", and the person's line says
  "Waiting to send", never that they are in. The queue holds ids only: a key, the event's slug, the sign-up's id and
  the people's ids (none for everyone on it), never a name or an address, in `localStorage` under `sc-door-queue`, so
  it outlasts a reload and signing out; it is sent the next time someone signs in and opens that event's door screen.
  A check-in the server refuses for good (the sign-up removed, a person gone) is dropped, and the screen says to find
  the person and check them in again. An undo is not queued. **A payment is never queued**: Paid, check in with no
  answer says the payment may not have been saved and to try again when there is signal; once the payment is saved,
  the check-in after it may wait in the queue. With no signal at all it is not sent: "No signal: try Paid, check in
  again when there is signal. Nothing was saved."
- **Signing out** clears the screen (the find box, the list and the walk-up form); only the queue stays.

**Add a walk-up** signs up someone who turns up at the door, in three steps on the team member's phone. It asks what
the public sign-up asks and no more, read by the public form's own rules (`validateSignup`):

1. **Who** (the team member, with them): each person's name and adult or youth (at most 8), the email the pass goes
   to, a phone number if they give one, the news box, and the sign-up form's questions as the public form asks them.
2. **The waiver** (the person, holding the phone): the live site version's waiver for the event, word for word, the
   guardian box when a youth is on it, photo permission, and their typed name. The words are the public sign-up's,
   from `GET walkup`. The walk-up names the site version it was drawn from, as the public form does, so the waiver
   saved with it is the one the person read, and a version it may no longer be sent from is refused (409
   `form_changed`), with the server's words.
3. **Paying** (the team member): the price, from the event (nothing typed sets it), paid now by pressing and holding
   the method (step 47), or **Pays later**, and **Check them in now**, on unless it is turned off. A free or hosted event skips paying.

`admin_add_walk_up` (0014) saves it through `register_signup_v2`, with its lock, its capacity check and its rules
unchanged, then the payment and the check-in, in one transaction, and marks the sign-up `walk_up`. One audit row,
`walk_up_added`, holds the team member and ids and counts only. One request id per walk-up, so pressing again after no
answer never adds it twice. The pass email then goes as at sign-up, with its QR code and, while it owes something and
paying online is on, its pay link. A full event says so and adds no one. Until 0014 is applied, Add a walk-up says
"Walk-ups aren't ready yet." and the rest of the door screen works.

**The QR code on the pass** (`lib/qr.js`, server only). The pass email carries the pass code as a QR code: a PNG made
on the server with the `qr` package (MIT or Apache-2.0, no dependencies; a server dependency that never reaches
`public/`), black modules on white with the standard's quiet zone of 4 modules, 12 pixels a module (348 pixels), shown
at 174. It holds the pass code and nothing else (`SC-XXXX-XXXX-XXXX`: version 1, error correction M). It goes as an
inline attachment, `pass-qr.png` with the content id `pass-qr`, shown with `<img src="cid:pass-qr">` and the alt text
"QR code for pass SC-XXXX-XXXX-XXXX", so a mail program that shows no images still shows the code. The text part keeps
the code as it was. The same PNG goes with a pass sent again (`pass/resend`, the waiting passes). The Resend fake keeps
attachments, so the tests read the PNG back.

## Sign-ups: the waitlist, the team's notes and a new event from an earlier one (step 25)

**The waitlist.** When an event is full, its card keeps its Register button on the site, and Register opens "This event
is full" with a short form instead of the four steps (see "The waitlist" in [site.md](site.md)). The entry is saved by
`POST /api/message` with `kind: 'waitlist'` in its own table, `waitlist` (0015), not as a message: an entry has a life
(waiting, offered a spot, signed up), one entry per address per event, counts of people, and goes with its event; a
message has none of those, and a new message kind would mean replacing `submit_message_v2` and the messages' kind check
under running code. So Messages has no Waitlist filter; the waitlist is on its event. The person gets "You're on the
waitlist for <event>" and each `TEAM_INBOX` address a notice, both recorded in the email history with the entry
(`email_log.waitlist_id`); a test address is never emailed. Joining again with the same address answers the first
entry, unchanged.

**The Waitlist part** (`#event/<slug>/waitlist`, owners and staff, `public/admin/portal-signups.js` with the pure
rules in `public/admin/signups.js`, `SCSIGNUPS`): a fifth part beside Sign-ups, Results, Details and Photos, shown when
the event has a waitlist (or the part is open). The top line says the spots free and the people waiting, "2 spots free,
5 waiting." (gold when a spot is free and someone waits). Each entry, first joined first, shows its name, how many
(adults and youth), its email and phone as links, when it joined, and its state: **Waiting**, **Spot offered** (when,
by whom, and how many times) or **Signed up** (when, with the pass code). Tick the people to offer a spot (at most 20
at a time) and press **Offer a spot to N people**: each is marked and emailed "A spot opened for <event>", with the
link `<site>/#signup/<slug>`, which opens that event's sign-up on the site by itself. Spots go first come, first served:
an offer holds no place. A sign-up from the same address for the event marks the entry Signed up (a trigger on
`registrations`, whoever made it: the site, a walk-up or the portal). With email off, offering still marks them and says
to call or text instead. **Remove** takes someone off at once, with a toast "Removed <name> from the waitlist." and
**Undo** for 10 seconds (the server keeps a removed entry 10 minutes, then deletes it, its address and its emails'
words blanked in the email history first). Owners have **Export the waitlist**: a CSV of the waitlist alone, apart
from the entrants' export. Refresh, the timer and coming back to the tab reload it.

**Today** has a row for each open event ahead with a capacity, a spot free and someone still waiting: "3 people on the
waitlist for June Circuit, and a spot is free" (or "and 2 spots are free"), for owners and staff, opening its Waitlist.
**Search** finds waitlist entries by name or email, in a Waitlist group, each opening its event's Waitlist.

**The team's note on a sign-up.** An opened sign-up has a **Team note** box (at most 500 characters, with a count)
and **Save note**; saving it empty removes it. Under it, "Written <when> by <name>." What is typed and not saved stays
through a refresh of the list. The list marks a sign-up with a note **Note**; Find on the event and Today's search find
it by the note's words (the search answers only that it has a note, never the words); the door screen shows it on the
sign-up's card, "Team note: …", before anyone is checked in (the door's queue still holds ids only, never a note); the
owners' CSV has a "Team note" column, last. It is never emailed, never on the site, never in a log, and its audit row,
`registration_note`, says only that it changed, on which event. Until 0015 is applied, saving says "Notes aren't ready
yet."

**The sunset, worked out** (step 48). On New event and on an event's Details, an empty Sunset time offers "Use 7:52 pm, worked out
for this date": the sunset at Jacksonville Beach or Tampa, whichever the city names; for any other city Jacksonville Beach's,
and it says so. It is pressed, never filled in by itself, and an event's own time always comes first (`public/shared/sun.js`).

**Make a new event from this one** (owners, on an event's Details): New event opens filled from it, with "From <event>.
Pick its date…": its name, check-in, start and sunset times, venue, address and city, kind, fees, capacity, the host fields,
challenges and running order. Never its slug, date, status, sign-ups, results, photos or messages: the date is left
empty, the slug follows the new date, and it saves as a draft through `POST event/create`, as New event does.

Until 0015 is applied: the site's waitlist form answers "The waitlist isn't open yet. Try again soon." (503
`waitlist_not_ready`), the Waitlist part "The waitlist isn't ready yet. Try again soon.", a note "Notes aren't ready
yet.", Today has no waitlist row and the search no Waitlist group; everything else works as before.

## Messages and volunteers (step 26)

Step 26 lets the team answer a message from the portal, hand it to a teammate, follow a booking request to Booked, and
confirm an event's volunteers. The screens are `public/admin/portal-messages.js` (a message's Reply, Hand to…, stage and
thread, and Bookings) and `public/admin/portal-volunteers.js` (an event's Volunteers); the handlers
`lib/admin/handlers/messages.js`, their pure readers and shapes `lib/admin/inbox.js`; the database
`0016_messages_volunteers.sql`.

- **Reply** (owners and staff): on a contact message, a privacy note, a booking request or a volunteer offer, never a
  claim (it has no address). The subject is filled in ("Re: your message to Sunset Circuit", "Re: your booking request
  (School field day, Wed Mar 6)", "Re: volunteering as Timers at June Circuit"), and the reply is plain text of 1 to 5,000
  characters; only `https://` addresses become links. It goes to that message's address only, from `EMAIL_FROM` with
  `EMAIL_REPLY_TO`, signed with the sender's name, through `sendEmail()` with the idempotency key
  `reply/<message id>/<request id>`, recorded in `email_log` as kind `reply` (Email's history lists it under
  **Replies**). A reserved test address is recorded and never emailed, as everywhere. With email off Reply says so
  ("Email is off on this deployment: nothing was sent and nothing was saved.", 409 `email_off`) and nothing is saved. Each reply is kept in
  `message_replies` and the message shows its thread: the message, then each reply with who sent it, when, and how its
  email went. Replying to a new message marks it read. A reply's words are never logged; its audit row
  (`message_replied`) holds the reply's and the email's ids only. Deleting a message deletes its replies, and their
  email records keep the counts but lose the address and the words.
- **Hand to…**: any message to anyone on the team (`assigned_to`, `assigned_at`, `assigned_by`), **Take it** for
  yourself, or **Nobody**. The message says "Handed to Morgan by Sasha, 12:04". One `message_assigned` audit row per
  change (the staff ids from and to); nobody is emailed. What is handed to you and not done is **Mine** in Messages and
  "N messages handed to you" on Today.
- **A booking request's stage**: New, Talking, Booked or Not booked (`stage`, null for New). **Booked** asks for the day
  (the request's own day filled in) and the start time at the venue, lasts an hour (`booked_for`, a `timestamptz` made
  from the day and time in America/New_York), and takes an optional price in dollars, kept as `price_cents`.
  **Bookings** (`#bookings`, under Events) lists the booked requests, those to come soonest first and then the past ones,
  each opening as in Messages. Today counts the requests still New with no reply: "N booking requests waiting for an
  answer".
- **An event's Volunteers** (`#event/<slug>/volunteers`, a part of every event): every offer to volunteer at it, grouped
  by role in the site's order (a role no longer on the site last), each with **Offered**, **Confirmed** or **Not
  needed** (`volunteer_state`, null for Offered) changed with one tap, and **Reply**. At the top, how many are confirmed
  for each role against how many it needs. Owners have **Email the volunteers**: the entrants' composer with the
  audience "Volunteers on this event", Confirmed (the default) or Everyone who offered, one email per address. Today
  shows "N volunteers to confirm" for the next event. The public counts (how many offered for a role) still count every
  offer.

Every change is one transaction with its audit row: `message_replied`, `message_assigned`, `message_stage` (the stage
codes from and to) and `message_volunteer` (the state codes from and to). Ids and codes only: never an address, a
name, a subject, a body, a day, a time or a price.

**Before 0016 is applied** the new columns, table and functions are not there: Reply, Hand to…, a stage, a volunteer's
state, Bookings and the Volunteers part answer 503 `not_ready`, "This isn't ready yet.", Mine is not shown, Today has
none of its three rows, and everything else works as step 25 left it. 0016 is additive and safe while production runs
the code from before it. Aqua applied it to production on December 15, 2026, before step 26 merged.

## Numbers and activity (step 27)

Two screens under More. Both read only: nothing on them changes anything but the CSV's audit row.

### Numbers

`#numbers`, for owners and staff, from one request, `GET numbers`, which reads one database function per kind of
number (migration 0017) at once. `#numbers/<slug>` opens an event, `?compare=` adds the past events laid over it.

- **The event** opens on the next event (the first not dated before today in New York; with none, the latest). Event
  chooses another, upcoming or past.
- **The tiles**: people going (adults, youth), sign-ups made ahead, walk-ups (step 24, counted apart), checked in,
  no-shows (a past event only: going and not checked in), volunteers confirmed (step 26) and, for an upcoming event or
  one with anyone waiting, the waitlist (step 25: entries not removed and not signed up, with their people).
- **Sign-ups over time**: a bar for the people who signed up each day, in New York time, and a line for the total so
  far, from the day sign-up opened (the first time the portal opened the event, or its first sign-up, whichever came
  first) to the event's day. Walk-ups are left out of the chart: they are counted apart. Compare with past events lays
  up to three past events' lines over it, by days before each event, with a key. The chart is plain SVG drawn by
  `public/admin/charts.js` (`SCCHARTS`): from step 34 the bars in coral, the total in ink and the past events in ink 3,
  mauve and tide, solid, long dashes and short dashes, every colour read from the portal's tokens, and a key naming
  them. Tap or
  point at a day to see its numbers. **Show as a table** shows the same numbers as a table per event (day, days before,
  people, total so far); the tables are always there for a screen reader, and the chart is hidden from it.
- **Each event**: one line per event, its people, check-ins, walk-ups, no-shows, volunteers and waitlist; a tap opens
  it.
- **Owners also see** how people paid, per event and across every event (paid at check-in by method, paid online with
  PayPal, comp, free, refunded and still unpaid, as counts and dollars, each sign-up once as it stands now), and the
  **returning athletes**: the people checked in at more than one event, matched by email and name (the email in lower
  case, the name with case, accents and spaces ignored; the same name on two emails is two people), how many and, behind
  Show who, their names and events. Their names are owners only: never in the CSV, never in a log, never in staff's
  answer.
- **On a phone** (under 700 px, step 37) it is one column: the chart takes its panel's width, the past events' chips are one
  line that scrolls sideways, the tiles go two to a row (a last one on its own takes the row), each event's numbers are a
  line of words with its zeros left out, and each table's rows are lines of words: "Paid at check-in: cash" over
  "3 sign-ups · 38% · $50.00". They are still tables to a screen reader, headings included, and what a phone leaves out
  (the chart's second sentence, how the comparison works) is still read out. On a computer nothing changed.
- **Download the numbers** (owners; "Download as CSV" before step 34): `GET numbers/export`, the numbers on the screen (each event, the chosen event's
  sign-ups per day and the events laid over it, how people paid, and how many came back), with no name in it. A
  `numbers_export` audit row is written first, with the event and counts; if it cannot be written there is no file.

Staff get the same events, tiles, chart and table; their answer has no `payments` and no `returning` key, and the
screen no money, no names and no download.

### Activity

`#activity`, owners only, from `GET activity`: the audit log, newest first, 50 at a time (Show older), each row one
sentence from `public/admin/portal-activity.js`, with who did it and when: "Morgan marked a sign-up paid (cash) for the
Fall Run", "Jordan handed a message to Sam", "Morgan added 2 walk-ups at the Fall Run". An action it has no sentence
for shows its code. Filters: **Person** (the team, deactivated members included), **Event** and **Kind** (Sign-ups and
payments, Check-in, Results, Emails, The site, Photos, Events, Messages, The team). Every audit action belongs to exactly one
kind, in `ACTIVITY_KINDS` in `lib/admin/numbers.js`, and a test fails when an action has no kind or no sentence.

Only the team's and the events' names are joined (and the teammate a message was handed to). Never an entrant's name,
an email, a pass code, a message's words or a removal's reason: `activity_details` (0017) keeps only an audit row's
numbers and codes.

**Before 0017 is applied** both screens say "This isn't ready yet." (503 `not_ready`), and everything else works.
0017 only reads, and is safe while production runs the code from before it. Aqua applied it to production before step
27 merged.

## Emailing entrants

The composer opens with "Email entrants" on an event's screen (owners). Email, under More, holds the history.

- Who: everyone on the event, the unpaid, or sign-ups picked by hand (1 to 500, all on that event), on any event,
  past ones included. Addresses come only from the database; no route takes an address to send to, except that the
  test goes to the signed-in owner's own address from their staff row. One email per address, compared without regard
  to case, each sent on its own: never a shared To, Cc or Bcc. Reserved test addresses are left out and listed in the
  preview. Event messages only: `news_opt_in` is not used and there is no unsubscribe link, and the composer says so.
- The message: a subject of 1 to 120 characters on one line, and a plain-text body of 1 to 5,000 characters.
  Everything is escaped; only text starting with `https://` becomes a link. `include_pass` adds each sign-up's
  people, pass code and what is owed or paid, and, when paying online is on and `SITE_URL` is set, "Pay now online:
  <link>" under each unpaid sign-up (its own link only). Every email ends "You are getting this because you signed up for
  {event} on {date}.", the team name and the site. From and Reply-To are the pass email's.
- Send: from step 34 the preview's slide to confirm ("Slide to send N emails", or Enter on its knob). The preview's
  count goes back as `expected_count`; if the audience has changed since, nothing is saved (409
  `audience_changed` with the new number, or `selection_changed`). Otherwise one `email_log` row and one queued
  recipient per address are saved in one transaction. The same `request_id` answers the first message again.
- Batches: the page calls `email/continue` again and again. Each call takes at most 10 queued recipients (row locks
  with `skip locked`, then `claimed_at`), sends them through `sendEmail()` one at a time, 250 ms apart, for at most
  about 20 seconds, and releases what it did not get to. Two tabs never take the same recipient; a claim older than
  five minutes belongs to a call that died and is taken again. The idempotency key is the same on every try, so
  Resend delivers it once. At take time a recipient whose sign-ups were removed, whose address changed or who is no
  longer unpaid (for the unpaid) is marked not sent with that reason. A sent recipient never becomes anything else.
- Quota: on `daily_quota_exceeded` or `monthly_quota_exceeded` sending stops, the rest stay queued, and the screen
  says when it can go on (Resend's daily quota resets at midnight UTC, shown in New York time; the monthly one has no
  fixed time). `rate_limit_exceeded` and `concurrent_idempotent_requests` put the recipient back and the page waits
  1.5 seconds. `invalid_idempotent_request` means Resend already took that key: it is recorded as sent.
- Stop marks everyone still queued as not sent, `stopped`. Retry puts failures back in the queue, except those that
  can never work: an HTTP 422 from Resend (a refused address or message) and `invalid_recipient`. Every other failure
  (403, 5xx, a timeout, a network error) can be retried. The test and "pass again" are sent at once and are never
  held: a quota there is a failure.
- Waiting passes (owner): the same sign-ups as `scripts/send-pending-passes.mjs` (events open or closed and still to
  come, no pass recorded as sent), in batches from their row on Today (the overview before step 23), with a count that
  follows. Test addresses are
  counted apart, and so (from step 7) are passes Resend refused for good (an HTTP 422, or not an address), shown as
  "N could not be delivered": sending those again cannot work, so they are neither counted as waiting nor taken. The
  script stays as it is. The pass, from here and from "pass again", carries the pay link as at sign-up.
- Pass again (owner and staff): the open sign-up says how its pass email went and offers "Email the pass again" (or
  "Send the pass to the new address" after an address correction). Each press carries a new `request_id`; a second
  pass to the same sign-up within a minute is refused (409 `too_soon`, with `retry_after` in seconds).
- History: newest first, with when, kind, event, subject, who sent it or "Automatic" (passes at sign-up and team
  notices), and counts. Unfinished messages sit at the top with Continue and Stop. The detail lists each recipient's
  address, status, reason in plain words and time, with "Try the N that failed again" when some can be retried.
- Leaving the screen loses nothing: a saved message waits in the history to be continued. Typed text survives a
  redraw and a reload of the list; nothing is kept in browser storage.
- Vercel: `api/admin.js` has `maxDuration` 60 (Hobby with Fluid compute allows up to 300). A batch stays well under
  it, and the page allows each call 58 seconds.

## Events, results, records and claims (step 8)

The event screen has three parts, each with its own address: `#event/<slug>` (Sign-ups), `#event/<slug>/results` and
`#event/<slug>/details`, and from step 9 a fourth, `#event/<slug>/photos` (see "Photos and video" in [media.md](media.md)). A new event is `#new-event` (owners). Details is editable by owners and read-only for staff.

**Events** (`lib/admin/events.js`, `admin_event_*` in 0008):

- Fields: `slug` (set at creation, never changed, `^[a-z0-9][a-z0-9-]{1,31}$`, unique: 409 `slug_taken`; the screen
  suggests one from the date, `jan16`), `name` (1 to 60, one line), `event_date`, `checkin_time`, `start_time`,
  `sunset_time` (optional, `HH:MM`), `venue`, `address`, `city` (optional, at most 80), `kind` (free, paid or hosted, by
  the `lib/fees.js` rules: paid needs a fee above 0, free and hosted keep both guest fees at 0, the host fields are for
  hosted only), `fee_adult_cents`, `fee_youth_cents` (dollars in the form, cents over the wire, at most $1,000),
  `capacity` (optional, 1 to 2000), `host_fee_cents`, `host_up_to`, `status`, `challenges` (1 to 4 of run, pushups,
  squats and plank, each once, in the order they are run: the board's tab order; a new event gets all four) and
  `schedule` (0 to 20 lines `{ time, title, note }`, title 1 to 40, note at most 80, kept in time order).
- A new event is always a draft. `open` only if its date is today or later (409 `date_passed`); `past` only if it is
  today or earlier (409 `date_ahead`). These two are checked only when the status or the date changes. Back to draft,
  or a new `kind`, while it has sign-ups: 409 `has_signups`. Taking off a challenge that has results: 409
  `has_results`. Delete: only a draft with no sign-ups, messages, emails or results (409 `in_use`).
- Allowed with a warning, before saving and in the answer's `warnings`: capacity below the people going
  (`capacity_below_going`), a new date on an event with sign-ups (`date_moved`, with "Email entrants"), new fees on an
  event with sign-ups (`fees_new_signups_only`: they apply to new sign-ups only).
- **Two phones.** An update carries the `updated_at` it loaded. If the row has changed since, nothing is saved: 409
  `changed_elsewhere` with the event as it is now, which the screen shows. `events.updated_at` is moved by a trigger on
  every change to the event's details, from anywhere (the portal, a script, the SQL editor), but not by publishing.
- The event's screen shows, under its name, the results state (none yet, "N results, not published", "Results
  live") and claims to check; for an open or closed event after its date, Today has "<event>: its day has passed"
  with **Mark it past** (owners), and Events says "its day has passed" (step 23; the overview's card before).

**Results** (`lib/challenges.js`, `lib/results.js`):

- One row per result: event, challenge, athlete name, value, and who entered and last changed it and when. Values are
  whole numbers: a time (run, plank) is 1 to 3599 seconds, typed and shown as `m:ss` (`1:18`, `118` and `78` are all
  78); reps (pushups, squats) 1 to 999. The four challenges, their unit and which way is best are constants in
  `public/shared/rules.js` (`CHALLENGES`, `LIMITS`), from step 19 the one copy: `lib/challenges.js` imports them,
  and the page, the portal and the results board read them as `SCRULES.CHALLENGES`.
- Names are 1 to 40 characters on one line, shown as typed. Empty is unclaimed: shown as "Unknown Athlete" with an
  Unclaimed tag. One result per name per challenge per event, compared without regard to case (409 `name_taken`);
  unclaimed results are exempt.
- Ranking: best first. Equal values share a place and the same points, and the next place skips (1, 1, 3). Points are
  the sample rule: 10 for first, one fewer for each place after, never below 1. The overall standings add each
  athlete's points across the challenges (names compared without regard to case; each unclaimed result is its own
  row).
- Entering, changing and removing results: owners and staff, from the event's date on (409 `not_yet`). Adding is
  idempotent on `request_id`.
- **Faster results (step 24).** Under each challenge's add form, **Enter a heat**: rows of name and value. Enter (Next
  on a phone) moves from the name to the value and from the value to the next row's name, saving the row as it goes,
  each row by itself with its own request id, so a row saved twice is saved once ("Already saved"). A row at the end is
  always empty for the next. **Paste a list** takes lines of "name, value" or name, tab, value (from a timing app or
  a spreadsheet), read by the same rules (`SCDOORCORE.readPaste`, then `SCRULES.readResultName` and `parseValue`) and
  put in the rows, where each can be checked; nothing is saved until **Save the rows**. A row with a problem stays,
  marked with what is wrong ("Enter the time as m:ss…"), and the others are saved. Every row goes through
  `POST results/save`, as one result does.
- Publishing: results show on the public site only once published (`results_published_at`). Owners and staff publish
  (not a draft, not before the date, not with no results); only owners take results down. After publishing, every
  saved change shows at the next load.

**Records:** one per challenge (`records`): name, value, date, and the event and result it came from while they
exist. A saved, named result on a published event that strictly beats its record gets "Make it the record" (owners and
staff). Owners can also set one by hand (a date from 2000 to today). A record never changes by itself: not when its
result is changed or removed, and not when a better result is entered.

**Claims:** `POST /api/message` with `{ request_id, kind: 'claim', name, details: { result_id }, website }`. The name
follows the results' rules; no email or phone. The rate limit (6 per 10 minutes) and the honeypot apply.
`submit_message_v2` (`submit_message` before step 15) checks the result exists, is on a published event and is unclaimed (409 `claimed`, 404
`result_not_found`), and that the name has no result in that challenge (409 `name_taken`). The team inbox gets a notice
with the event, challenge, value and claimed name. In the portal, Messages shows "Result claim" with a link to the
event's Results, where open claims sit at the top. **Assign** names the result, marks the claim done and every other
open claim on that result done; **Dismiss** marks it done and changes nothing else. Owners and staff do both. Removing
a result closes its claims.

**The public board** (`GET /api/results`, `public_results()`): `{ events: [{ slug, name, date, challenges: [{
challenge, results: [{ id, name, value, shown }] }] }], records: [{ challenge, name, value, shown, date }] }`, events
newest first, results best first, an unclaimed result's name `null`. Only non-draft events with published results.
Never anything unpublished, a claim, an entered-by, or anything from sign-ups.

## Sessions

- Two cookies, `__Host-sc-access` (the Supabase access token, as long as it lives) and `__Host-sc-refresh` (the
  refresh token, 30 days, written again every time it is used). Both `HttpOnly`, `Secure`, `SameSite=Lax`,
  `Path=/`, no `Domain`. Page scripts cannot read them. Only sign-in, a refresh, a password change and sign-out
  write them; a refused session never clears them, so a late answer cannot wipe cookies another request has just
  renewed.
- Every request checks the access token with the Auth server (`getUser`), which notices a revoked session at once.
  An expired token is refreshed once and the new cookies go on the answer. Two requests that refresh together both
  succeed: Auth answers a reused refresh token within its reuse interval (10 seconds by default), and `api.js`
  checks `me` once more before treating a 401 as signed out.
- Sign-in, refresh and token checks run on a new supabase-js client per call, with the publishable key and no
  stored session or auto refresh. The secret-key client in `lib/db.js` is used for the database and `auth.admin.*`
  only. Never sign a person in on it.
- Old sessions stop at once after a password change (Auth deletes every session of a user whose password changes;
  the portal then signs in afresh and calls `signOut('others')`), a reset (the same, then `signOut('global')`) and a
  deactivation (the portal refuses an inactive staff row on every request, and Auth gets an unknowable password and
  a ban).
- Passwords are 12 to 72 characters (and at most 72 bytes, the bcrypt limit), not the current one and not the
  person's email, with no composition rules. Temporary passwords look like `7K4M-XR9W-H3AY-M2FW`: 16 characters
  from the pass-code alphabet, made on the server, answered once, never stored or logged.
- Sign-in is rate limited with the existing limiter: 20 tries per connection in 10 minutes and 10 per address in 15
  minutes, counted right or wrong (`login` and `login_email` in `lib/ratelimit.js`). A password change counts too.
- Every sign-in, sign-out, team change, password change, password reset and message status change is one row in
  `audit_log`, and so is every payment change, check-in or undo, correction, removal and export, and every message to entrants
  saved, batch sent, stopped or retried, test, batch of waiting passes and pass sent again, with who did it and counts,
  and every flagged PayPal payment an owner marks as dealt with. From step 8 also every event created, changed or
  deleted (with the field names), result saved or removed, publish and take-down, record set and claim assigned or
  dismissed, with ids, counts, challenges and field names. From step 9 also every upload started and confirmed,
  item changed (with the field names), list reordered, slot set, item deleted and batch of unfinished uploads
  cleared, with ids, kinds, counts, bytes and field names. From step 11 also every site draft saved, version
  published, draft discarded and version restored, with version numbers and changed-key counts, and from step 12 every
preview link made (`site_preview_link`, with the version number and the kind; never the token or the link). Step 16's
`site/state` and `site/check-links` write no audit row. Never an address, a
  subject or a body, never an athlete's or entrant's name, never a caption, alt text, note, credit or file name, and
  never a word of the site document.

## Supabase Auth settings

In the Supabase dashboard for "Sunset Circuit Supabase", Authentication:

- Turn off "Allow new users to sign up". People are only ever created by the portal.
- Leave the password requirements at none (or at most a minimum length of 16), or Auth refuses the temporary
  passwords and the portal says so.
- Keep refresh token rotation on and the reuse interval at its default of 10 seconds.

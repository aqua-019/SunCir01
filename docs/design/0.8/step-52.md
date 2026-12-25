# Step 52: 0.8 checked, and closed

What the last step of 0.8 checked, what it found, and what it decided. How to show the version is in [../../demo.md](../../demo.md), the
speed in [../../perf.md](../../perf.md) ("Step 52"). It adds nothing new.

## The rules, and what holds each

| 0.8's rule | Held by |
|---|---|
| Every word at 4.5:1, or 3:1 from 24 px, on both sides of what it sits on | ASSERT 18, new: each `color:` of each stylesheet has its pairs. ASSERT 5 (axe) on every view |
| Nothing bright passes behind words, the evening's grounds among them | ASSERT 21, new, on the drawn page. The quiet patch, on every view (step 45) |
| One particle field at a time | ASSERT 19, new, and `e2e/journeys/drift.spec.js` (step 45) |
| None when it should be still | A hidden tab, High contrast and Particle water off: ASSERT 19, new. Motion off and reduced motion: ASSERT 8. A window, Pause and 20 seconds: `drift.spec.js` |
| Every control changes while it is pressed | ASSERT 17 (step 47) |
| 44 px of a finger | ASSERT 11 |
| No two page changes at once, none with motion off | ASSERT 20, new: one function starts them. `e2e/journeys/portal-places.spec.js` sees it (step 47) |
| Three button ranks, and Ink and the cut stay out | ASSERT 12, and `test/look.test.js` (step 44) |
| The counts of sizes, corners, shadows and spacing | `test/look-scale.test.js` (step 44) |
| The weights | `test/build.test.js`, new: the home page 72.9 + 12 KB, what every portal screen loads 220.3 + 20, Payments' own files 15 |
| The known lists stay empty | Both are. A new entry fails unless it has its measured value and a reason |

## What the checks found

- **The pay page's mark on a waiting state could not be seen in Sunrise.** Its clock was the ground's cream on the sun's coral, 2.3:1. It
  is the sun's own dark now, as every word on a sun is, 6.9:1 in every set.
- **Nothing else.** The rest passed as it was.
- **"Audit rows hold version numbers, counts and flags"** (a database test) counted a `site_published` row a screenshot run had left,
  dated 2030. It reads the rows of its own version.

## The nine tasks

Walked on a phone (390) and a computer (1440), as staff and as an owner, on the local stack with the same code and its made-up people.
All nine can be done, and every one was done on the first try but where the table says otherwise.

| Task | How it went |
|---|---|
| 1. Next month's event from the last one | First try. "Or start from an earlier event", the date, and "Use 5:48 PM, worked out for this date". Owners only |
| 2. A flyer, and a word on the home page | The flyer took two tries: turned on before its words were written, it asked for "alt text", and the box is called "What the flyer says". Fixed |
| 3. Sign up, and find that person | First try, by name, in Today's search |
| 4. Cash at the door, check in, a walk-up | First try. Paid and in is one tap; a walk-up is three steps |
| 5. Undo a payment, refund another | First try. The question before undoing said that the note and the time "are cleared", which stopped being true with the payments record. Fixed |
| 6. Who paid by Venmo last month, and the list | Venmo and the download on the first try. **Last month cannot be chosen**: only this month, this year or all. The help says how to get there; the choice itself is left (below) |
| 7. Results, a tie, publish, the episode | First try. Enter saves a heat's row; a level result is settled by pressing the row and correcting its time. After publishing, the strip under the event's name still said "No results yet". Fixed |
| 8. What is ready for PayPal and Bitcoin, the sample | First try. "The guide" went to a page only this repository's owner can open. It is inside the portal now |
| 9. The site's colours, and the portal's own | First try |

**Fixed**, all small:

- "Not shown. Write what the flyer says first, for people who cannot see it."
- "They owe it again. The payments record keeps the payment, and that it was undone."
- The strip under an event's name follows what was just read or saved: results, claims and photos.
- Eleven messages sent people "back to the overview", a screen that went in step 23. They say Events, Today or the page.
- The help on finding a payment says how to see last month's.

**Left**, for Aqua to choose from:

- **"Last month" on Payments.** The choice is made in the database (`admin_payment_entries`), so it needs a migration.
- Editor Mode's Preview, on a phone, opens at the top of the page and at a computer's width, not at the part being edited. "Show it in the
  preview", in a part of the page, is there for that.
- "How the site is set up" has a line for email, for paying online and for uploads, and none for Bitcoin. Payments has its card.
- An address of an event that does not exist says so, over the strip of the event looked at before it.

## What was decided

- **The guides come from the server, and there is one copy.** `GET payments/guide` reads `docs/paypal-turn-on.md`, or the parts of
  `docs/bitcoin.md` that are for the team, and the browser draws them as text. A file in `public/` could not hold PayPal's guide: no
  browser file may name the two keys (step 50), and it would be a second copy to keep right.
- **They open inside the card**, not in a window: the guide says what to look at in the card, and Check now is a step of it.
- **2.5 KB when one is opened**, and nothing before: 0.1 KB in Payments' own files is the button.
- **Emptying the payments record refuses by itself** while a sign-up with entries is still there, or live money is in it. A test runs the very
  lines that stand in [payments.md](../../payments.md).

## The money, read as somebody trying to cheat it

Steps 49 to 51's routes, and what stops each. Nothing got through.

| Tried | What stops it | Its test |
|---|---|---|
| Another amount | The amount is the sign-up's own, read from the database. PayPal, the pay page's bitcoin and the door's code | `pay-routes`, `bitcoin-portal`; **new** in `bitcoin-routes` |
| Another person's token, or order | A token is 64 characters by chance, and shows an event and numbers, never a name. An order pays only the sign-up it was made for | **new** in `pay-routes`; `bitcoin-routes` |
| A made-up notification | PayPal's is checked with PayPal before anything is read from it. Bitcoin's proves an id alone, and the service is then asked | `pay-routes`, `bitcoin-routes` |
| A repeated one | An event is handled once, and the same news twice changes nothing | `pay-routes`, `db/payments`, `db/bitcoin` |
| Staff asking for an owner's route | 403 before the database is asked, for all eight of them | `payments-record`, `paypal-refund`, `paypal-ready`, `bitcoin-portal`, `admin-payments` |
| A refund larger than the payment | Refused before PayPal is asked. Should PayPal say so itself, no more leaves the record than came in | `paypal-refund`; **new** in `db/payments` |
| A sandbox payment on a real sign-up | Flagged as a test, the sign-up still owes, nothing in the record | `pay-routes`, `db/bitcoin`; **new** in `db/payments` for PayPal's |

Then every built file (88), every answer of one whole journeys run (22,001, of them 4,346 from `/api`) and that run's log (28,697 lines) were searched
for this server's own keys and passwords by value, and for anything shaped like a key: Supabase's, Resend's, OpenNode's and PayPal's fakes, a
private key, a signed token, a database's address. The log was searched for an email address, a pass code, a phone number, a
cookie and any long token too. **Nothing was found.** A key planted in an answer, and an address in a log, were.

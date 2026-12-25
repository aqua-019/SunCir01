The payments record (step 49): every payment and every refund, by every way of paying, that nobody can quietly change.

# Payments

One record, the table `payment_entries` (migration `0020_payments_record.sql`, [database.md](database.md)). Paying online
is [paypal.md](paypal.md)'s; what the team can press, and who may, is [portal.md](portal.md)'s.

## What a row is

| Column | What |
|---|---|
| `id`, `created_at` | as every table |
| `happened_at` | when the money moved: when it was recorded, or PayPal's capture time |
| `kind` | `payment` (money in), `refund` (money given back) or `correction` (the record was wrong: the payment never stood) |
| `method` | cash, card, paypal, venmo, zelle, bitcoin or other |
| `amount_cents` | always above zero; `kind` says which way it goes |
| `registration_id`, `event_id` | set to null when the sign-up or the event is removed |
| `pass_code` | a copy, as `payments` keeps, so a removed sign-up keeps its receipt |
| `recorded_by` | the staff member, or null when PayPal or the Bitcoin service did it |
| `source` | `team`, `paypal`, `bitcoin` or `start` (the rows 0020 made) |
| `payment_id` | the `payments` row, for a payment through PayPal |
| `corrects` | the payment a correction takes back or a refund gives back |
| `note` | the payment's note, at most 200 characters. It stays for good, so under every field for one stands "Kept with the payment. Leave out phone numbers and anything private." (step 50, `NOTE_KEPT` in `dom.js`) |

No name, email or phone: a name is read from the sign-up when the list is shown.

**A sum** is payments, less refunds, less corrections. That is the only rule; every total on every screen is it.

**Rows are added and never changed or deleted.** A trigger refuses both (`payment_entry_fixed`), the server's own key
holds no such privilege, and one thing gets through: the database setting `registration_id` or `event_id` to null when the
sign-up or the event goes. A mistake is put right by a new row, a correction, and both stay.

## What writes it

Each in the same transaction that changes the sign-up, under its row lock, so two phones at once make one entry.

| What happens | Entries |
|---|---|
| Marked paid (`admin_set_payment`), or a walk-up paid at the door (`admin_add_walk_up`) | a payment |
| Paid another way | a correction of the payment that stood, and a payment |
| Marked refunded | a refund of what is left of it |
| Back to unpaid, or made comp | a correction of what is left of it. Comp has no entry of its own |
| A new note only, or the same again | nothing |
| PayPal takes a payment (`pay_capture_record`) | a payment, at PayPal's capture time |
| PayPal gives back all of it, or a part (`pay_refund_record`) | a refund of that amount, and never more than is left |
| A bitcoin invoice is paid (`bitcoin_change`, step 51) | a payment, `source` bitcoin, `recorded_by` null, at the time the service gives |
| The sign-up is removed | nothing: its entries stay, without it |

- **A sandbox payment is never in the record**, nor what is done to it later. The same holds for bitcoin's `dev` (step 51).
- **PayPal or bitcoin money a sign-up did not owe** (it had already paid another way, or the amount was not the sign-up's) waits for an
  owner under "Payments to check", and is not in the record or in any total. Refunded in full in PayPal, both the
  payment and its refund go in. Money for a sign-up that was removed is in it from the start: it was paid and is still held. Bitcoin's
  goes out again when an owner marks it as dealt with.
- **Refund a sign-up before you remove it.** Once it is gone, nobody can mark a payment by hand on it; PayPal's own refunds
  still arrive.
- **Part payments** are not possible: a payment is always the sign-up's whole amount. A bitcoin payment that came short is not in the
  record until the rest arrives; an owner sees it under "Payments to check" ([bitcoin.md](bitcoin.md)).

**The start rows.** 0020 made one payment for each sign-up that was paid or refunded when it ran, and for each live PayPal
payment whose sign-up had been removed, with its own time and person, and beside it a refund for what had gone back. Its
select skips whatever has an entry already, so running it again adds nothing.

## Emptying it, once, before launch

A payment marked while the site is shown or tried stays in the record, whatever is removed afterwards. So Aqua empties it **once**: after the last
demo ([demo.md](demo.md)) and **before the first real payment**, by any way of paying. In Supabase, the project "Sunset Circuit Supabase", SQL
Editor, a new query.

**1. Look first.** It changes nothing. One line for each event, way of paying and kind:

```sql
select coalesce(e.name, '(event removed)') as event, p.method, p.kind, p.source, count(*) as entries,
       round(sum(p.amount_cents) / 100.0, 2) as dollars, min(p.happened_at) as first, max(p.happened_at) as last,
       count(p.registration_id) as sign_ups_still_there
  from public.payment_entries as p
  left join public.events as e on e.id = p.event_id
 group by 1, 2, 3, 4
 order by last desc;
```

Go on only if every line is a demo or a test. **If one is money somebody really paid, stop**: the record is in use, and stays as it is. Where
`sign_ups_still_there` is above 0, remove those sample sign-ups in the portal first, or they would say Paid with nothing in the record.

**2. Empty it.** It does nothing, and says why, while an entry belongs to a sign-up that is still there or came from PayPal's or Bitcoin's live
account:

```sql
do $$
begin
  lock table public.payment_entries in access exclusive mode;
  if exists (select 1 from public.payment_entries where registration_id is not null or source in ('paypal', 'bitcoin')) then
    raise exception 'Not emptied: a sign-up that is still there has entries, or live money is in the record.';
  end if;
  truncate table public.payment_entries;
end $$;
```

**3. Run the first query again**: no lines. Payments in the portal says there are none yet.

**Never again after launch.** From the first real payment on, this is the only list of what people paid. There is no way back: nothing keeps a copy,
and the sign-ups would say Paid with nothing to show for it. A mistake after that is put right by a new row, as above. Nothing in the site can do
this: the server's own key may only read and add.

## The screen

`#payments`, owners. Its files load the first time it opens (`PAY_FILES` in `admin.js`): `public/admin/payments.js` and
`payments.css`, from step 50 `paypal.js`, which a sign-up paid online loads on its own the first time one opens, and from step 51
`bitcoin.js` and `bitcoin.css`, which Bitcoin at the door or in Sign-ups loads on its own.

- **Payments to check**, first, whenever there is one: PayPal's, and from step 51 bitcoin's, the latest first.
- **Is PayPal ready?** (step 50): a card with a line for each part of paying online, and Check now
  ([paypal.md](paypal.md)).
- **Is Bitcoin ready?** (step 51): the same for bitcoin, with See a sample invoice ([bitcoin.md](bitcoin.md)).
- **The total** of what is shown, with a bar of its parts by method. Each part is a button in words, with its amount: press
  one to see only that way of paying. The bar and the parts stay whole while one is chosen.
- **The filters** are in the address: `#payments?method=cash&event=dec19&when=month`. `when` is `month` or `year`, in New
  York; "This event" is the event today, or the next one, and is the same as choosing it from the list.
- **The list**, newest first, 50 at a time. A refund and a correction are rows of their own, and the payment they belong
  to says so.
- **A row opens into its receipt**: every entry of that sign-up in order, in words, a link to the sign-up, and what can be
  done next.
- **Record a payment**: find who paid, choose how, hold. It is `admin_set_payment`, for the sign-up's whole amount.
- **Refund $40 through PayPal** (step 50), on the receipt of a sign-up paid online: an alert, all of it or a part, then a
  hold. The refund is in the record at once, and a part shows "$10 of $40 sent back" ([paypal.md](paypal.md), "Refunds").
- **Record a refund**: hold, after a line that says where the money has to be given back, for every other way of paying.
  Paid online with paying online off, it says to refund in PayPal, whose refund then arrives by itself.
- **Download**: a CSV of what is shown. In and Out are columns of their own: In added up, less Out added up, is the total.

A sign-up's own entries are on the sign-up, under "How this was paid", for staff too.

## The routes

All `/api/admin`, owners only. Before 0020 is applied each answers 503 `payments_not_ready`, "The payments record isn't
ready yet.", and everything else works as it did.

| Route | What |
|---|---|
| `GET payments?method=&event=&when=&before=` | `{ this_event, events, total_cents, count, parts, entries, next }`. The total and the count are of everything the filters leave; `parts` are by method, whatever method is chosen; `next` goes back as `before` for the next 50. A filter it does not know is 400 `invalid`, never ignored |
| `GET payments?unpaid=1` | `{ unpaid: [{ id, pass_code, total_cents, event, people: [{ name }] }] }`: who a payment can be recorded for, at most 1,000. The browser searches it, so no name is ever in an address |
| `GET payments/entry?id=` | `{ pass_code, event, registration, entries }`: the receipt, by any of its entries. `registration` is null once the sign-up is removed. 404 `not_found` |
| `GET payments/export?method=&event=&when=` | the CSV, with an audit row `payments_export` first (codes and counts only) |

`POST payments/refund` and `POST payments/check` (step 50) are [paypal.md](paypal.md)'s. Recording goes through `POST payment`, as on the sign-up. `GET event` and `POST payment` give each sign-up its `entries`,
left out before 0020 or when they cannot be read.

## The numbers agree

The record, an event's totals, Numbers' "How people paid" and the CSV give the same sums. `test/db/payments-agree.test.js`
makes 200 sign-ups, changes their payments at random 1,000 times and checks them all after each 50:

- a paid sign-up's entries add up to its total, less what PayPal gave back in part; any other's add up to nothing;
- Numbers' "Paid at check-in", "Paid online", "Given back in part" and "From sign-ups removed since" add up to the record's
  total, for each event and for all of them;
- the parts by method add up to the total, and so does the CSV, In less Out.

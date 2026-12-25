A ten-minute walk through the site and the portal, for Aqua and Sasha: what to press, what to say, what is a sample, and what to clear away.

# Showing 0.8

On the live site, https://suncirc.vercel.app, with a phone (the visitor's and the door's) and a computer on the big screen (an
owner's). A preview shows the same, but refuses to publish.

## Before

1. **Open one event for sign-up.** Portal, Events, the event, Details, Status **Open**, Save changes. With none open, every Register button
   only says "Sign-up opens soon". On December 24, 2026 the live site lists one, Tampa Circuit: Closed, free, and
   its venue to confirm. A free event has no Cash or Venmo, so minutes 4 to 6 want one with a price: New event, for the demo alone.
2. **Sign up two made-up people**, as a visitor would: *Sample Harbor*, `harbor@example.com`, and *Sample Dune*, `dune@example.com`. No email
   reaches an `@example.com` address. Never use a real person's sign-up: their name would be on the big screen. For the same reason stay out of
   Messages, and of the Sign-ups of events people really came to.
3. **On the computer**, sign in and open four tabs: the home page, `/admin`, `/admin/#payments` and `/pay?sample=bitcoin`. **On the phone**, sign in
   at `/admin`, then open the home page.
4. The particles rest after 20 seconds with nobody moving. A page left open on the big screen looks still until somebody moves or scrolls:
   scroll a little as you start to talk.

## The walk

| Min | Where | Press | Say |
|---|---|---|---|
| 0 | Computer, home page | Scroll slowly from top to bottom | "The page is one evening. It starts before sunset and ends at night" |
| 1 | The Board | An earlier date, then a challenge | "Every result is kept. Anyone can find their own and claim it" |
| 2 | Phone, home page | Register; *Sample Tide*, `tide@example.com`; tick both boxes of the waiver; send | "Four short steps, and this is their pass" |
| 3 | Phone, `/admin` | Today | "Today says what needs you, and nothing else. The sky is the sun over Jax Beach right now" |
| 4 | Phone, Today, Check-in | Type `Tide`; Cash; Undo is beside it. On a free event, Check in | "Paid and in, with one tap. It works with no signal too: check-ins wait on the phone" |
| 5 | Phone, Add a walk-up | *Sample Walker*, `walker@example.com`; both boxes and the name again; hold Venmo | "Someone who just turns up takes three steps" |
| 6 | Computer, Payments | Refresh; press Cash; press a row | "Every dollar, however it was paid. Nobody can change a line, only add one" |
| 7 | Computer, sample invoice | Pay it; Start again; Pay too little; Start again; Run out time | "This is how paying in bitcoin will look. Nothing here is real, and nothing is recorded" |
| 8 | Computer, Events | The line of events; New event; "Or start from an earlier event"; pick a date; ← Events, and nothing is saved | "Next month's event is last month's with a new date, and it knows when the sun sets" |
| 9 | Computer, Editor | Look, at the left: Colours, motion, water and sound; Sunrise; look at the preview; Undo | "You change the words, photos and colours yourselves, and nobody sees it until you publish" |

Don't press Publish in the demo: on the live site it is real.

## What is real, and what is not yet

| | |
|---|---|
| **Real** | Sign-ups, passes, check-in, walk-ups, messages, results, photos, the payments record, Editor Mode. What you do is saved |
| **A sample** | `/pay?sample=bitcoin`. Every outcome can be pressed. Its code pays nobody, it calls no service, and nothing is recorded |
| **Waiting for PayPal's keys** | Paying online. Until then everybody pays at check-in ([paypal-turn-on.md](paypal-turn-on.md)) |
| **Waiting for Sasha's choice and a key** | Bitcoin: kept, or turned into dollars ([bitcoin.md](bitcoin.md)) |
| **Waiting for email to be turned on** | Passes by email, reminders, and emails to everyone on an event. The pass shows on the screen after sign-up |
| **Waiting for Sasha's words** | The waiver and the photo permission, which still say "Sunset Circuit supplies the wording" |

## If the network is slow

- **Open the four tabs before anyone comes in.** The sample invoice needs nothing more once it is open: every outcome works with no network.
- A home page that is open scrolls, and its board and events work. Register does not.
- The door finds people and checks them in with no signal, once its list has loaded: "Check in, still owes". "Offline · 1 to send" shows, and it goes
  by itself when the signal is back. Marking somebody paid needs the network, and says so.
- A phone's own hotspot is enough: the home page is about 80 KB before its photos.

## After

1. **Remove the four sample sign-ups.** Portal, Events, the event, Sign-ups, open each one, **Remove this sign-up**: the last four of its pass code, and "Demo". Owners
   only. Their names, addresses and check-ins are gone, and their places are free.
2. **Then set the event back** to what it was: Tampa to Closed, an event made for the demo to Draft, which takes it off the site. Draft is refused while a
   sign-up is there.
3. **Discard the draft** in Editor Mode: More, Discard the draft. Undo puts the colours back, but the draft it saved is still there.
4. **What was paid in the demo stays in the payments record**, without a name, whatever is removed. That is on purpose
   ([payments.md](payments.md)). It is cleared once, before the first real payment:

### Emptying the payments record, once

Aqua does this once: after the last demo and **before the first real payment**. Supabase, "Sunset Circuit Supabase", SQL Editor. First see what
is in it; this changes nothing:

```sql
select coalesce(e.name, '(event removed)') as event, p.method, p.kind, p.source, count(*) as entries,
       round(sum(p.amount_cents) / 100.0, 2) as dollars, min(p.happened_at) as first, max(p.happened_at) as last,
       count(p.registration_id) as sign_ups_still_there
  from public.payment_entries as p
  left join public.events as e on e.id = p.event_id
 group by 1, 2, 3, 4
 order by last desc;
```

Go on only if every line is a demo or a test, and `sign_ups_still_there` is 0 (remove those sign-ups first). Then:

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

**Never again after launch.** From the first real payment on, this is the only list of what people paid, and nothing keeps a copy. More:
[payments.md](payments.md#emptying-it-once-before-launch).

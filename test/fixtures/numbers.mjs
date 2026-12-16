// Numbers (step 27): two past events made by hand, whose every number is known, for the database tests
// (test/db/numbers.test.js), the journeys (e2e/journeys/numbers.spec.js) and the screenshots (e2e/support/views.js).
//
// The fall event's sign-ups fall either side of New York midnight, in summer time and in winter time; the spring event
// shares two people with it (by email and name, with the accents, the case and the spaces different) and two who do not
// count as coming back (one never checked in, one used another email). The fall event also has a walk-up on its day
// (step 24: counted apart, and not in the sign-ups per day), four waitlist entries (step 25: two still on the list,
// one signed up, one removed) and two volunteer offers, one confirmed (step 26). Test names and example.com addresses
// only.
//
// numbersSql(prefix) is the SQL that makes them (run it as the database's owner: it also writes one audit row, the day
// sign-up opened); numbersGoneSql(prefix) removes them again. EXPECTED is what Numbers must answer, worked out by hand.

const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

export const FALL = { name: 'Numbers Fall Run', event_date: '2025-11-08' };
export const SPRING = { name: 'Numbers Spring Run', event_date: '2025-05-17' };

// [created_at (UTC), contact email, total cents, payment status, method, PayPal capture, people [name, division, in],
//  walk-up]
const FALL_SIGNUPS = [
  ['2025-10-14T16:00:00Z', 'jose@example.com', 2000, 'paid', 'cash', null, [['José Núñez', 'adult', true]]],
  ['2025-10-14T20:00:00Z', 'park@example.com', 3000, 'paid', 'card', null, [['Mia Park', 'adult', true], ['Kai Park', 'youth', false]]],
  // 23:30 on October 19 in New York (summer time), already October 20 in UTC
  ['2025-10-20T03:30:00Z', 'lee.fall@example.com', 2000, 'paid', 'paypal', 'NUMTEST-CAPTURE-1', [['Sam Lee', 'adult', true]]],
  // 00:30 on October 20 in New York
  ['2025-10-20T04:30:00Z', 'dee@example.com', 4000, 'comp', null, null, [['Dee Moss', 'adult', true], ['Ray Moss', 'adult', true]]],
  ['2025-11-01T14:00:00Z', 'gus@example.com', 2000, 'refunded', 'cash', null, [['Gus Ward', 'adult', true]]],
  // 23:30 on November 4 in New York (winter time), already November 5 in UTC
  ['2025-11-05T04:30:00Z', 'eve@example.com', 2000, 'unpaid', null, null, [['Eve Hart', 'adult', false]]],
  ['2025-11-08T15:00:00Z', 'fay@example.com', 1000, 'paid', 'cash', null, [['Fay Lin', 'youth', true]]],
  // a walk-up at the door, 15:40 on the day in New York, paid in cash
  ['2025-11-08T20:40:00Z', 'walk@example.com', 2000, 'paid', 'cash', null, [['Rob Walk', 'adult', true]], true],
];
// The fall event's waitlist: [name, email, adults, youth, offered, signed up, removed]
const FALL_WAITLIST = [
  ['Ana Wait', 'ana.wait@example.com', 2, 0, false, false, false],
  ['Ben Wait', 'ben.wait@example.com', 1, 1, true, false, false],
  ['Cy Wait', 'cy.wait@example.com', 1, 0, true, true, false],
  ['Di Wait', 'di.wait@example.com', 3, 0, false, false, true],
];
const SPRING_SIGNUPS = [
  ['2025-04-20T16:00:00Z', 'JOSE@Example.com', 2000, 'paid', 'cash', null, [['jose nunez', 'adult', true]]],
  ['2025-05-01T16:00:00Z', 'park@example.com', 0, 'free', null, null, [['Mia Park', 'adult', false]]],
  ['2025-05-10T16:00:00Z', 'lee.spring@example.com', 2000, 'paid', 'card', null, [['Sam Lee', 'adult', true]]],
  ['2025-05-16T16:00:00Z', 'dee@example.com', 2000, 'unpaid', null, null, [['Dee  Moss', 'adult', true]]],
];

export const slugs = (prefix) => ({ fall: `${prefix}fall`, spring: `${prefix}spring` });

function waitlistSql(slug, list) {
  const at = "'2025-11-01T16:00:00Z'";
  return list.map(([name, email, adults, youth, offered, signedUp, removed]) =>
    `insert into public.waitlist (created_at, event_id, request_id, name, email, adults, youth, offers, offered_at, signed_up_at, removed_at)
      values (${at}, (select id from public.events where slug = ${lit(slug)}), gen_random_uuid(), ${lit(name)}, ${lit(email)}, ${adults}, ${youth},
        ${offered ? 1 : 0}, ${offered ? at : 'null'}, ${signedUp ? at : 'null'}, ${removed ? at : 'null'});`).join('\n');
}

function eventSql(slug, e, signups, tag) {
  const out = [`insert into public.events (slug, name, event_date, checkin_time, start_time, venue, city, kind, fee_adult_cents,
      fee_youth_cents, capacity, status)
    values (${lit(slug)}, ${lit(e.name)}, ${lit(e.event_date)}, '15:30', '16:00', 'Test Park', 'Testville, FL', 'paid', 2000, 1000, 40, 'past');`];
  signups.forEach(([at, email, cents, status, method, ref, people, walkUp = false], i) => {
    const reg = `(select id from public.registrations where pass_code = ${lit(`${tag}-${i}`)})`;
    out.push(`insert into public.registrations (created_at, event_id, pass_code, contact_email, waiver_signed_name, waiver_signed_at,
        total_cents, payment_status, payment_method, payment_ref, paid_at, walk_up)
      values (${lit(at)}, (select id from public.events where slug = ${lit(slug)}), ${lit(`${tag}-${i}`)}, ${lit(email)},
        'Test Signer', ${lit(at)}, ${cents}, ${lit(status)}, ${lit(method)}, ${lit(ref)}, ${status === 'paid' ? lit(at) : 'null'}, ${walkUp});`);
    for (const [name, division, checkedIn] of people) {
      out.push(`insert into public.entrants (created_at, registration_id, event_id, full_name, division, checked_in_at)
        select ${lit(at)}, r.id, r.event_id, ${lit(name)}, ${lit(division)}, ${checkedIn ? `(${lit(e.event_date)}::date + time '15:45') at time zone 'America/New_York'` : 'null'}
          from public.registrations as r where r.id = ${reg};`);
    }
  });
  return out.join('\n');
}

/** The SQL that makes both events, their sign-ups, a volunteer and the day the fall event's sign-up opened. */
export function numbersSql(prefix) {
  const s = slugs(prefix);
  const tag = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `begin;
${eventSql(s.fall, FALL, FALL_SIGNUPS, `${tag}F`)}
${eventSql(s.spring, SPRING, SPRING_SIGNUPS, `${tag}S`)}
${waitlistSql(s.fall, FALL_WAITLIST)}
insert into public.messages (created_at, kind, event_id, from_name, from_email, body, status, volunteer_state)
  values ('2025-10-02T16:00:00Z', 'volunteer', (select id from public.events where slug = ${lit(s.fall)}), 'Test Helper', 'helper@example.com', 'Test offer', 'done', 'confirmed'),
         ('2025-10-03T16:00:00Z', 'volunteer', (select id from public.events where slug = ${lit(s.fall)}), null, null, 'No address given', 'done', null);
insert into public.audit_log (created_at, staff_id, action, target_type, target_id, details)
  values ('2025-10-01T14:00:00Z', null, 'event_updated', 'event', (select id from public.events where slug = ${lit(s.fall)}),
          jsonb_build_object('event', ${lit(s.fall)}, 'fields', jsonb_build_array('status'), 'status_from', 'draft', 'status_to', 'open'));
commit;`;
}

/** The SQL that removes both events and everything made with them. */
export function numbersGoneSql(prefix) {
  const s = slugs(prefix);
  const ids = `(select id from public.events where slug in (${lit(s.fall)}, ${lit(s.spring)}))`;
  return `begin;
delete from public.audit_log where (target_type = 'event' and target_id in ${ids})
   or details ->> 'event_id' in (select id::text from public.events where slug in (${lit(s.fall)}, ${lit(s.spring)}))
   or details ->> 'event' in (${lit(s.fall)}, ${lit(s.spring)});
delete from public.messages where event_id in ${ids};
delete from public.waitlist where event_id in ${ids};
delete from public.entrants where event_id in ${ids};
delete from public.registrations where event_id in ${ids};
delete from public.events where id in ${ids};
commit;`;
}

// What Numbers answers for them, worked out by hand from the lists above.
export const EXPECTED = {
  fall: {
    // registrations: made ahead (the walk-up apart); people, adults and checked in count the walk-up
    registrations: 7, people: 10, adults: 8, youth: 2, walk_ups: 1, checked_in: 8, no_shows: 2, volunteers: 1,
    waitlist: 2, waitlist_people: 4,
    opened_on: '2025-10-01', first_day: '2025-10-01', last_day: '2025-11-08',
    days: [
      { day: '2025-10-14', days_before: 25, people: 3, total: 3 },
      { day: '2025-10-19', days_before: 20, people: 1, total: 4 },
      { day: '2025-10-20', days_before: 19, people: 2, total: 6 },
      { day: '2025-11-01', days_before: 7, people: 1, total: 7 },
      { day: '2025-11-04', days_before: 4, people: 1, total: 8 },
      { day: '2025-11-08', days_before: 0, people: 1, total: 9 },
    ],
    payments: [
      { kind: 'at_checkin', method: 'cash', count: 3, cents: 5000 },
      { kind: 'at_checkin', method: 'card', count: 1, cents: 3000 },
      { kind: 'online', method: null, count: 1, cents: 2000 },
      { kind: 'comp', method: null, count: 1, cents: 4000 },
      { kind: 'refunded', method: null, count: 1, cents: 2000 },
      { kind: 'unpaid', method: null, count: 1, cents: 2000 },
    ],
  },
  spring: {
    registrations: 4, people: 4, adults: 4, youth: 0, walk_ups: 0, checked_in: 3, no_shows: 1, volunteers: 0,
    waitlist: 0, waitlist_people: 0,
    opened_on: '2025-04-20', first_day: '2025-04-20', last_day: '2025-05-17',
    days: [
      { day: '2025-04-20', days_before: 27, people: 1, total: 1 },
      { day: '2025-05-01', days_before: 16, people: 1, total: 2 },
      { day: '2025-05-10', days_before: 7, people: 1, total: 3 },
      { day: '2025-05-16', days_before: 1, people: 1, total: 4 },
    ],
    payments: [
      { kind: 'at_checkin', method: 'cash', count: 1, cents: 2000 },
      { kind: 'at_checkin', method: 'card', count: 1, cents: 2000 },
      { kind: 'free', method: null, count: 1, cents: 0 },
      { kind: 'unpaid', method: null, count: 1, cents: 2000 },
    ],
  },
  // checked in at both, by email and name: José (accents, case and the email's case differ) and Dee (two spaces)
  returning: [
    { name: 'Dee Moss', count: 2 },
    { name: 'José Núñez', count: 2 },
  ],
  // in both, but not coming back: Mia never checked in at the spring run; Sam used another email
  notReturning: ['Mia Park', 'Sam Lee'],
};

// An event's day (step 48): an event of a test's own, dated today in New York, with as many sign-ups of one person each
// as it asks for, so that the portal's Today has a day to follow. The clock is set with settings({ clock: '15:30' }).
import { runSql, literal, entriesGoneSql } from '../../scripts/sql.mjs';
import { makeEvent, dropEvent } from './fixtures.js';

/** A day in New York, `add` days from today: YYYY-MM-DD. */
export function dayIn(add = 0) {
  return new Date(Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())) + add * 86_400_000).toISOString().slice(0, 10);
}

/**
 * people: how many are going, the first `here` of them checked in, the first `paid` having paid $20 in cash today (the
 * rest owe it), all but the last `unsigned` with their waiver signed. fields: the event's own columns.
 */
export function makeNight(u, { people = 0, here = 0, paid = people, unsigned = 0, ...fields } = {}) {
  const e = makeEvent(u, {
    name: `Low Tide Circuit ${u}`, event_date: dayIn(0), checkin_time: '15:00', start_time: '16:00', sunset_time: '17:49',
    kind: 'paid', fee_adult_cents: 2000, fee_youth_cents: 1000, capacity: 200, challenges: '{run,pushups,plank}', ...fields,
  });
  if (people) {
    runSql(`with g as (
        insert into public.registrations (event_id, pass_code, contact_email, payment_status, payment_method, paid_at, total_cents, waiver_signed_name, waiver_signed_at)
        select e.id, 'S48-' || ${literal(u)} || '-' || n, 'person' || n || '@example.com', case when n <= ${paid} then 'paid' else 'unpaid' end,
          case when n <= ${paid} then 'cash' end, case when n <= ${paid} then now() end, 2000,
          case when n <= ${people - unsigned} then 'Person ' || n end, case when n <= ${people - unsigned} then now() end
        from public.events e, generate_series(1, ${people}) n where e.slug = ${literal(e.slug)} returning id, event_id, pass_code)
      insert into public.entrants (registration_id, event_id, full_name, division, checked_in_at)
      select g.id, g.event_id, 'Person ' || split_part(g.pass_code, '-', 3), 'adult', case when split_part(g.pass_code, '-', 3)::int <= ${here} then now() end from g;`);
  }
  return e;
}

/** Results by challenge: { run: [['Trey', 65], …] }. */
export function addResults(slug, results) {
  const lines = Object.entries(results).flatMap(([challenge, list]) => list.map(([name, value]) => `(${literal(challenge)}, ${literal(name)}, ${value})`));
  runSql(`insert into public.results (event_id, challenge, name, value) select e.id, v.c, v.n, v.x from public.events e, (values ${lines.join(', ')}) as v(c, n, x) where e.slug = ${literal(slug)};`);
}
export function publish(slug, on = true) {
  runSql(`update public.events set results_published_at = ${on ? 'now()' : 'null'} where slug = ${literal(slug)};`);
}

export function dropNight(slug) {
  runSql(`begin; ${entriesGoneSql(`e.event_id = (select v.id from public.events as v where v.slug = ${literal(slug)})`)} commit;
    delete from public.payments where registration_id in (select g.id from public.registrations g join public.events e on e.id = g.event_id where e.slug = ${literal(slug)});
    delete from public.results where event_id = (select id from public.events where slug = ${literal(slug)});`);
  dropEvent(slug);
}

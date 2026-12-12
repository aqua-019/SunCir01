// Portal journey 9: the owner's CSV export. One row per person, and the sign-up total column adds up to the event's
// total.
import { test, expect, unique, signIn, sql, registerByApi } from '../support/fixtures.js';

/** RFC 4180 fields: quotes doubled inside quoted fields, CRLF between rows. */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\r' && text[i + 1] === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

test('the export has one row per person, and its totals add up to the event total', async ({ page, request }) => {
  const u = unique();
  // A family of three and a solo, so the export has a sign-up with more than one person.
  await registerByApi(request, { event: 'jun15', email: `csv.${u}@example.com`, people: [
    { name: `Rae Ledger ${u}`, division: 'adult' }, { name: `Kit Ledger ${u}`, division: 'youth' }, { name: `Lou Ledger ${u}`, division: 'youth' }] });
  await registerByApi(request, { event: 'jun15', email: `csv1.${u}@example.com`, people: [{ name: `Sol Ledger ${u}`, division: 'adult' }] });
  const audits = Number(sql.value(`select count(*) from public.audit_log where action = 'export'`));

  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^sunset-circuit-jun15-entrants-\d{4}-\d{2}-\d{2}\.csv$/);
  const raw = Buffer.from(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c)));
  expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 byte-order mark
  const text = raw.subarray(3).toString('utf8');
  expect(text.endsWith('\r\n')).toBe(true);
  const [header, ...rows] = parseCsv(text);
  expect(header.slice(0, 3)).toEqual(['Event', 'Pass code', 'Name']);

  const [people, totalCents, signups] = sql.rows(`select (select count(*) from public.entrants n join public.registrations g on g.id = n.registration_id where g.event_id = e.id),
      (select coalesce(sum(total_cents), 0) from public.registrations g where g.event_id = e.id),
      (select count(*) from public.registrations g where g.event_id = e.id)
    from public.events e where e.slug = 'jun15'`)[0].map(Number);
  expect(rows).toHaveLength(people);
  expect(rows.every((r) => r.length === header.length)).toBe(true);
  expect(rows.every((r) => r[0] === 'June Circuit')).toBe(true);

  const totalCol = header.indexOf('Sign-up total (USD)');
  const cents = rows.map((r) => r[totalCol]).filter(Boolean).map((v) => {
    expect(v).toMatch(/^\d+\.\d{2}$/);
    return Math.round(Number(v) * 100);
  });
  expect(cents).toHaveLength(signups); // on each sign-up's first row only
  expect(cents.reduce((a, b) => a + b, 0)).toBe(totalCents);

  // The family: three rows with one pass code, the total on the first only.
  const family = rows.filter((r) => r[2].endsWith(`Ledger ${u}`) && r[2] !== `Sol Ledger ${u}`);
  expect(family.map((r) => [r[2], r[3]])).toEqual([[`Rae Ledger ${u}`, 'Adult'], [`Kit Ledger ${u}`, 'Youth'], [`Lou Ledger ${u}`, 'Youth']]);
  expect(new Set(family.map((r) => r[1])).size).toBe(1);
  expect(family.map((r) => r[totalCol])).toEqual(['40.00', '', '']);

  // The export is in the audit log.
  expect(Number(sql.value(`select count(*) from public.audit_log where action = 'export'`))).toBe(audits + 1);
});

// Portal journeys: the payments record (step 49, docs/payments.md). A payment by each way of paying, found on Payments;
// one changed, undone, taken again and refunded, read back as its receipt and as "How this was paid" on the sign-up; the
// download, whose sums are the screen's; staff, who have no Payments; and a list longer than one page.
import { randomUUID } from 'node:crypto';
import { test, expect, unique, signIn, adminCall, makeEvent, dropEvent, sql } from '../support/fixtures.js';
import { openSignUp, holdOn, asked } from '../support/portal.js';
import { dayIn } from '../support/night.js';
import { makeBooks, dropBooks } from '../support/books.js';

const lit = sql.literal;
const said = (page, text) => page.getByRole('status').filter({ hasText: text });
const list = (page) => page.getByRole('region', { name: 'The payments', exact: true }).locator('.pm-list > li');
const receipt = (page) => page.getByRole('region', { name: 'Receipt' });
const total = (page) => page.getByRole('region', { name: 'What was taken' }).locator('.lk-num');

// An event today of each journey's own ($20 an adult), gone again after it, with its sign-ups and their entries.
const made = [];
test.afterEach(() => { for (const slug of made.splice(0)) dropEvent(slug); });
function eventToday() {
  const u = unique(), slug = `pay-${u}`;
  made.push(slug);
  return makeEvent(u, { slug, name: `Ledger Circuit ${u}`, event_date: dayIn(0), kind: 'paid', fee_adult_cents: 2000, fee_youth_cents: 1000, capacity: 90 });
}
/** Sign-ups that owe $20 each, by name. Answers [{ id, name, code }]. */
function owing(event, names) {
  const regs = names.map((name, n) => ({ id: randomUUID(), name, code: `PAY-${unique()}-${1000 + n}`.toUpperCase() }));
  const ev = `(select id from public.events where slug = ${lit(event.slug)})`;
  sql.run(`insert into public.registrations (id, event_id, pass_code, contact_email, total_cents, waiver_signed_name, waiver_signed_at)
      values ${regs.map((r) => `(${lit(r.id)}, ${ev}, ${lit(r.code)}, 'ledger@example.com', 2000, ${lit(r.name)}, now())`).join(', ')};
    insert into public.entrants (registration_id, event_id, full_name, division)
      values ${regs.map((r) => `(${lit(r.id)}, ${ev}, ${lit(r.name)}, 'adult')`).join(', ')};`);
  return regs;
}
const paid = async (page, r, status, method = null) => expect((await adminCall(page, 'payment', { registration_id: r.id, status, method, note: null })).status).toBe(200);

test('a payment by each way of paying is found on Payments, by how, by event and after a reload', { tag: '@phone' }, async ({ page }) => {
  const event = eventToday(), WAYS = ['Cash', 'Card', 'PayPal', 'Venmo', 'Zelle', 'Bitcoin', 'Other'];
  const people = owing(event, WAYS.map((w) => `Lark ${w}ley`));
  await signIn(page, 'owner');
  await page.goto(`/admin/#payments?event=${event.slug}`);
  await expect(page.getByText('Nothing like this yet.')).toBeVisible();

  // The first from Payments: who, how, a note, and held. Without how, nothing is recorded.
  await page.getByRole('button', { name: 'Record a payment' }).click();
  const box = page.getByRole('dialog', { name: 'Record a payment' });
  await box.getByRole('searchbox', { name: 'Who paid?' }).fill(people[0].code.slice(-4) + ' ' + 'nobody');
  await expect(box.getByRole('status')).toHaveText('Nobody who still owes matches that.');
  await box.getByRole('searchbox', { name: 'Who paid?' }).fill('Lark Cashley');
  await box.getByRole('button', { name: /^Lark Cashley.*\$20\.00$/ }).filter({ hasText: event.name }).click();
  const hold = box.getByRole('button', { name: 'Hold to record $20.00' });
  await holdOn(page, hold);
  await expect(box.getByRole('alert')).toHaveText('Choose how they paid.');
  await box.getByRole('group', { name: 'How did they pay?' }).getByRole('radio', { name: 'Cash', exact: true }).check();
  await box.getByRole('textbox', { name: 'Note, optional' }).fill('Two tens');
  await holdOn(page, hold);
  await expect(said(page, 'Recorded: $20.00 by cash, Lark Cashley.')).toBeVisible();
  await expect(box).toHaveCount(0);
  // Its receipt opens by itself.
  await expect(receipt(page).getByRole('listitem')).toHaveCount(1);
  await expect(receipt(page).getByRole('listitem')).toContainText(/^Cash\$20\.00Taken at the door by .+, \d{1,2}:\d{2} [AP]MNote: Two tens$/);

  for (const [n, r] of people.entries()) if (n) await paid(page, r, 'paid', WAYS[n].toLowerCase());
  await page.reload();
  await expect(total(page)).toHaveText('$140.00');
  await expect(list(page)).toHaveCount(7);
  const how = page.getByRole('group', { name: 'How it was paid' });
  for (const [n, w] of WAYS.entries()) {
    await how.getByRole('button', { name: `${w} $20.00` }).click();
    await expect(list(page), w).toHaveCount(1);
    await expect(list(page)).toContainText(people[n].name);
    await expect(total(page)).toHaveText('$20.00');
  }
  // The address keeps what was chosen.
  await expect(page).toHaveURL(new RegExp(`#payments\\?method=other&event=${event.slug}$`));
  await page.reload();
  await expect(how.getByRole('button', { name: 'Other $20.00' })).toHaveAttribute('aria-pressed', 'true');
  await expect(list(page)).toHaveCount(1);
  await how.getByRole('button', { name: 'All', exact: true }).click();
  await expect(list(page)).toHaveCount(7);
  await expect(page.getByRole('radio', { name: 'This event' })).toBeVisible();
});

test('a payment changed, undone, taken again and refunded reads back as its receipt, and on the sign-up', { tag: '@phone' }, async ({ page }) => {
  const event = eventToday(), [r] = owing(event, ['Marlow Quill']);
  await signIn(page, 'owner');
  await paid(page, r, 'paid', 'cash');
  // On the sign-up: Venmo, not cash. Then back to unpaid.
  await page.goto(`/admin/#event/${event.slug}`);
  await openSignUp(page, r.name);
  const pick = async (group, word) => {
    if (!(await page.locator('form.pay-form').isVisible())) await page.getByText(/^(Change payment|Other payment changes)$/).click();
    await page.getByRole('group', { name: group }).getByRole('radio', { name: word, exact: true }).check();
  };
  await pick('How they paid', 'Venmo');
  await page.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.locator('.reg-pay')).toContainText('Paid $20.00 by Venmo');
  await pick('Status', 'Unpaid');
  await (await asked(page, page.getByRole('button', { name: 'Save payment' }), { title: 'Mark this sign-up unpaid?', yes: 'Mark unpaid' })).getByRole('button', { name: 'Mark unpaid' }).click();
  await expect(page.locator('.reg-pay')).toContainText('Unpaid');

  // On Payments: a row for each entry, the newest first; the payments that were taken back say so.
  await page.goto(`/admin/#payments?event=${event.slug}`);
  await expect(list(page)).toHaveCount(4);
  await expect(total(page)).toHaveText('$0.00');
  await expect(list(page).nth(0)).toContainText(/Venmo, undone.*−\$20\.00/);
  await expect(list(page).nth(1)).toContainText(/Venmo · .*Undone\$20\.00/);
  await list(page).nth(0).getByRole('button').click();
  const lines = receipt(page).getByRole('listitem');
  await expect(lines).toHaveText([/^Cash\$20\.00Taken at the door by /, /^Cash−\$20\.00Undone by /, /^Venmo\$20\.00Taken at the door by /, /^Venmo−\$20\.00Undone by /]);
  await expect(receipt(page)).toContainText('$20.00 is owed now.');

  // Taken again from the receipt, then given back: let go early, nothing is recorded.
  await receipt(page).getByRole('button', { name: 'Record a payment' }).click();
  const box = page.getByRole('dialog', { name: 'Record a payment' });
  await box.getByRole('radio', { name: 'Zelle', exact: true }).check();
  await holdOn(page, box.getByRole('button', { name: 'Hold to record $20.00' }));
  await expect(lines).toHaveCount(5);
  await expect(total(page)).toHaveText('$20.00');
  await expect(receipt(page)).toContainText('For a refund, first send the $20.00 back in Zelle, then hold.');
  const refund = receipt(page).getByRole('button', { name: 'Hold to record the refund' });
  await holdOn(page, refund, { ms: 400 });
  await expect(refund).not.toHaveAttribute('data-lk-held');
  expect(sql.value(`select payment_status from public.registrations where id = ${lit(r.id)}`)).toBe('paid');
  await holdOn(page, refund);
  await expect(said(page, 'Refund recorded.')).toBeVisible();
  await expect(lines).toHaveCount(6);
  await expect(lines.last()).toHaveText(/^Zelle−\$20\.00Refunded by .+, \d{1,2}:\d{2} [AP]M$/);
  await expect(receipt(page)).toContainText('Refunded: nothing more to give back.');
  await expect(total(page)).toHaveText('$0.00');

  await receipt(page).getByRole('link', { name: 'Open the sign-up' }).click();
  await page.getByText('How this was paid', { exact: true }).click();
  await expect(page.locator('.pe').getByRole('listitem')).toHaveCount(6);
  await expect(page.locator('.pe').getByRole('listitem').last()).toContainText('Refunded by ');
});

test('the download holds what is shown, adds up to the total, and is written to the audit log first', { tag: '@phone' }, async ({ page }) => {
  const u = unique();
  made.push(`wl-${u}-d`, `wl-${u}-b`);
  const { door, before } = makeBooks(u);
  try {
    await signIn(page, 'owner');
    await page.goto(`/admin/#payments?event=${door.slug}`);
    const screen = await total(page).textContent(), rows = await page.locator('.pm-count').textContent();
    const audits = () => sql.rows(`select details ->> 'event', details ->> 'rows', details ->> 'total_cents' from public.audit_log where action = 'payments_export' and details ->> 'event' = ${lit(door.slug)}`);
    expect(audits()).toEqual([]);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download these payments as a CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(new RegExp(`^sunset-circuit-payments-${door.slug}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
    const lines = Buffer.concat(await (await download.createReadStream()).toArray()).toString('utf8').replace(/^\uFEFF/, '').trimEnd().split('\r\n').map((l) => l.split(','));
    expect(lines[0]).toEqual(['When (New York)', 'What', 'How', 'In (USD)', 'Out (USD)', 'Event', 'Event date', 'Pass code', 'Name', 'Recorded by', 'Note']);
    expect(`${lines.length - 1} entries`).toBe(rows);
    const cents = lines.slice(1).reduce((n, l) => n + Math.round(l[3] * 100) - Math.round(l[4] * 100), 0);
    expect(cents).toBe(Math.round(Number(screen.replace(/[$,]/g, '')) * 100));
    expect(audits()).toEqual([[door.slug, String(lines.length - 1), String(cents)]]);

    // A sign-up removed since: its money stays, without a name.
    await page.goto(`/admin/#payments?event=${before.slug}&method=zelle`);
    const gone = list(page).filter({ hasText: 'A sign-up removed since' });
    await gone.getByRole('button').click();
    await expect(receipt(page)).toContainText('The sign-up was removed. What was paid stays in the record.');
    await expect(receipt(page).getByRole('link')).toHaveCount(0);
  } finally { dropBooks(u); }
});

test('staff cannot open Payments, or ask the server for it, and see how a sign-up was paid on the sign-up', { tag: '@phone' }, async ({ page }) => {
  const event = eventToday(), [r] = owing(event, ['Sable Finch']);
  await signIn(page, 'staff');
  await paid(page, r, 'paid', 'venmo');
  const asks = [];
  page.on('request', (q) => { if (/payments/.test(q.url())) asks.push(new URL(q.url()).pathname); });
  await page.goto('/admin/#payments');
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Payments', level: 1 })).toBeHidden();
  expect(asks.filter((p) => p !== '/admin/'), 'neither the screen\'s files nor the record are asked for').toEqual([]);
  const entry = sql.value(`select id from public.payment_entries where registration_id = ${lit(r.id)}`);
  for (const route of ['payments', `payments/entry?id=${entry}`, 'payments/export', 'payments?unpaid=1']) expect((await adminCall(page, route)).status, route).toBe(403);

  await page.goto(`/admin/#event/${event.slug}`);
  await openSignUp(page, r.name);
  await page.getByText('How this was paid', { exact: true }).click();
  await expect(page.locator('.pe').getByRole('listitem')).toHaveText([/^Venmo\$20\.00Taken at the door by .+, \d{1,2}:\d{2} [AP]M$/]);
});

test('a long list comes 50 at a time; a sign-up paid on another phone meanwhile is not paid twice; not ready says so', async ({ page }) => {
  const u = unique(), event = eventToday(), [r] = owing(event, ['Teal Harrow']);
  const { door } = makeBooks(u, { many: 90 });
  try {
    await signIn(page, 'owner');
    await page.goto(`/admin/#payments?event=${door.slug}`);
    await expect(list(page)).toHaveCount(50);
    const count = Number(/^The latest 50 of (\d+)$/.exec(await page.locator('.pm-count').textContent())[1]);
    expect(count).toBeGreaterThan(50);
    await page.getByRole('button', { name: 'Show older ones' }).click();
    await expect(list(page)).toHaveCount(count);
    await expect(list(page).nth(50).getByRole('button')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Show older ones' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Record a payment' }).click();
    const box = page.getByRole('dialog', { name: 'Record a payment' });
    await box.getByRole('searchbox', { name: 'Who paid?' }).fill('Teal Harrow');
    await box.getByRole('button', { name: /^Teal Harrow/ }).filter({ hasText: event.name }).click();
    await box.getByRole('radio', { name: 'Card', exact: true }).check();
    await paid(page, r, 'paid', 'cash');
    await holdOn(page, box.getByRole('button', { name: 'Hold to record $20.00' }));
    await expect(box.getByRole('alert')).toHaveText('This sign-up does not owe anything any more: it may have been paid on another phone. Nothing was recorded.');
    expect(sql.rows(`select kind, method from public.payment_entries where registration_id = ${lit(r.id)}`)).toEqual([['payment', 'cash']]);
    await box.getByRole('button', { name: 'Close' }).click();

    await page.route(/\/api\/admin\/payments/, (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'payments_not_ready', message: 'The payments record is not set up yet.' } }) }));
    await page.reload();
    await expect(page.getByText('Money taken is still saved on each sign-up.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'See the numbers' })).toBeVisible();
  } finally { dropBooks(u); }
});

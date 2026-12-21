// Portal journeys, step 26: messages and volunteers.
//   1. Reply to a contact message: the Resend fake gets one email, to that address only, with the reply's idempotency
//      key, and the message shows the thread.
//   2. With email off, Reply says so in plain words and nothing is saved.
//   3. A message handed to the staff member, who sees it on Today and under Mine, handed to them.
//   4. A booking request moved to Booked with a day, a time and a price, then shown in Bookings.
//   5. A volunteer confirmed, then Email the volunteers to the confirmed ones only.
//   6. @phone: Reply on a phone.
import { randomUUID, randomBytes } from 'node:crypto';
import { test, expect, unique, signIn, adminCall, sql, secret, BASE } from '../support/fixtures.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';
import { isTestAddress } from '../../lib/email.js';

/** A message sent from the site, as its forms send one. Answers the message's id. */
async function siteMessage(request, data) {
  const r = await request.post('/api/message', { headers: { origin: BASE }, data: { request_id: randomUUID(), website: '', phone: '', ...data } });
  expect(r.status(), JSON.stringify((await r.json()).error || {})).toBe(201);
  return sql.value(`select id from public.messages where from_email = ${sql.literal(data.email)} order by created_at desc limit 1`);
}

/** The message's item on the Messages screen under All (a replied message is read, so not under New), opened, the
 *  page loaded afresh. */
async function openMessage(page, name) {
  await page.goto('/admin/#messages/all');
  await page.reload();
  const item = page.locator('li.msg').filter({ hasText: name });
  await item.locator('summary').click();
  return item;
}

/** An owner whose own address can be emailed (owner@example.com never would), signed in on the page. */
async function mailOwner(page, u) {
  await signIn(page, 'owner');
  const email = `vee.${u}@${FAKE_DOMAIN}`;
  const made = await adminCall(page, 'staff', { name: `Vee Lantern ${u}`, email, role: 'owner' });
  expect(made.status).toBe(201);
  await page.request.post('/api/admin/logout', { headers: { origin: BASE } });
  const temp = secret(made.data.temporary_password);
  const password = secret(`lantern ${randomBytes(9).toString('base64url')} quay`);
  expect((await page.request.post('/api/admin/login', { data: { email, password: temp }, headers: { origin: BASE } })).status()).toBe(200);
  expect((await page.request.post('/api/admin/password', { data: { current: temp, new: password }, headers: { origin: BASE } })).status()).toBe(200);
  return email;
}

const forget = (u) => sql.run(`delete from public.messages where from_name like ${sql.literal(`%${u}`)}`);

test('reply to a contact message: one email to that address only, with its key, and the thread', async ({ page, request, fakes }) => {
  const u = unique();
  const name = `Hal Pier ${u}`, email = `hal.${u}@${FAKE_DOMAIN}`;
  const id = await siteMessage(request, { kind: 'contact', name, email, message: `Where do we park on the night? ${u}` });
  await signIn(page, 'owner');
  const item = await openMessage(page, name);
  await item.getByRole('button', { name: 'Reply', exact: true }).click();
  const form = item.getByRole('form', { name: `Reply to ${name}` });
  await expect(form.getByRole('textbox', { name: 'Subject' })).toHaveValue('Re: your message to Sunset Circuit');
  await form.getByRole('textbox', { name: 'Reply' }).fill(`Park on 2nd Ave ${u}.\nThe map: https://sunset-circuit.com/#where`);
  await form.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Reply sent to ${email}.` })).toBeVisible();

  const mail = (await fakes.emails()).filter((m) => m.text.includes(`Park on 2nd Ave ${u}`));
  expect(mail).toHaveLength(1);
  expect([].concat(mail[0].to)).toEqual([email]);
  expect(mail[0].subject).toBe('Re: your message to Sunset Circuit');
  expect(mail[0].idempotency_key).toMatch(new RegExp(`^reply/${id}/[0-9a-f-]{36}$`));
  expect(mail[0].text).toContain('Morgan Tidewell');
  expect(mail[0].html).toContain('<a href="https://sunset-circuit.com/#where">');
  expect(sql.value(`select count(*) from public.message_replies where message_id = ${sql.literal(id)}`)).toBe('1');

  // The thread: their message, then the reply with who sent it, when and how it went. Replying read the message.
  const thread = item.getByRole('list', { name: 'The thread' });
  await expect(thread.getByRole('listitem')).toHaveCount(2);
  await expect(thread.getByRole('listitem').first()).toContainText(`Where do we park on the night? ${u}`);
  await expect(thread.getByRole('listitem').nth(1)).toContainText('Reply from Morgan Tidewell');
  await expect(thread.getByRole('listitem').nth(1)).toContainText('Sent');
  await expect(item.locator('.msg-status')).toHaveText('Read');
  // and after a reload
  const again = await openMessage(page, name);
  await expect(again.getByRole('list', { name: 'The thread' }).getByRole('listitem')).toHaveCount(2);
  forget(u);
});

test('email off: Reply says so, and nothing is saved or sent', async ({ page, request, settings, fakes }) => {
  const u = unique();
  const name = `Ida Dune ${u}`, email = `ida.${u}@${FAKE_DOMAIN}`;
  const id = await siteMessage(request, { kind: 'contact', name, email, message: `Is there a youth race? ${u}` });
  await settings({ email: false });
  await signIn(page, 'owner');
  const item = await openMessage(page, name);
  await item.getByRole('button', { name: 'Reply', exact: true }).click();
  const form = item.getByRole('form', { name: `Reply to ${name}` });
  await form.getByRole('textbox', { name: 'Reply' }).fill(`Yes, from age 10. ${u}`);
  await form.getByRole('button', { name: 'Send reply' }).click();
  await expect(form.getByRole('alert')).toHaveText(/^Email is off on this deployment: nothing was sent and nothing was saved\./);
  expect(sql.value(`select count(*) from public.message_replies where message_id = ${sql.literal(id)}`)).toBe('0');
  expect((await fakes.emails()).filter((m) => [].concat(m.to).includes(email))).toEqual([]);
  await expect(item.locator('.msg-status')).toHaveText('New');
  forget(u);
});

test('a message handed to the staff member, who sees it on Today and under Mine', async ({ page, request }) => {
  const u = unique();
  const name = `Cal Reef ${u}`;
  await siteMessage(request, { kind: 'contact', name, email: `cal.${u}@example.com`, message: `Can we bring a dog? ${u}` });
  await signIn(page, 'owner');
  let item = await openMessage(page, name);
  await item.getByRole('button', { name: 'Hand to…' }).click();
  await item.getByRole('combobox', { name: 'Hand to' }).selectOption({ label: 'Jordan Saltmarsh' });
  await item.getByRole('button', { name: 'Hand over' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Handed to Jordan Saltmarsh.' })).toBeVisible();
  await expect(item.locator('summary')).toContainText('Handed to Jordan Saltmarsh by Morgan Tidewell');

  await page.request.post('/api/admin/logout', { headers: { origin: BASE } });
  await signIn(page, 'staff');
  // Today: "N messages handed to you", leading to Mine (the page loaded afresh, as the staff member).
  await page.goto('/admin/#today');
  await page.reload();
  const row = page.locator('li.need.k-mine');
  await expect(row).toContainText(/\d+ messages? handed to you/);
  const before = Number((await row.locator('.need-t').innerText()).match(/\d+/)[0]);
  await row.getByRole('link').click();
  await expect(page).toHaveURL(/#messages\/mine$/);
  // Step 32: the filters are the kit's filter chips (no .chip class any more): found by their role and name.
  const chip = page.getByRole('navigation', { name: 'Show messages' }).getByRole('link', { name: /^Mine/ });
  await expect(chip).toHaveAttribute('aria-current', 'true');
  await expect(chip.locator('.num')).toHaveText(String(before));
  item = page.locator('li.msg').filter({ hasText: name });
  await item.locator('summary').click();
  await expect(item.locator('summary')).toContainText('Handed to Jordan Saltmarsh by Morgan Tidewell');
  // It is theirs: no Take it, and Hand to… still there to pass it on.
  await expect(item.getByRole('button', { name: 'Take it' })).toHaveCount(0);
  await expect(item.getByRole('button', { name: 'Hand to…' })).toBeVisible();
  // Done: no longer theirs to do.
  await item.getByRole('button', { name: 'Mark done' }).click();
  await expect(chip.locator('.num')).toHaveText(String(before - 1));
  forget(u);
});

test('a booking request moved to Booked with a day, a time and a price, then in Bookings', async ({ page, request }) => {
  const u = unique();
  const name = `Bea Gull ${u}`;
  const id = await siteMessage(request, { kind: 'booking', name, email: `bea.${u}@example.com`, message: `Field day for our school. ${u}`,
    details: { what: 'school', date: '2030-03-06', city: 'Tampa', people: 40, pay: 'host', extras: [], estimate_cents: 0 } });
  await signIn(page, 'owner');
  const item = await openMessage(page, name);
  await expect(item.locator('summary')).toContainText('New');
  await item.getByRole('radio', { name: 'Talking' }).check();
  await expect(page.getByRole('status').filter({ hasText: 'Moved to Talking.' })).toBeVisible();
  await item.getByRole('radio', { name: 'Booked', exact: true }).check();
  await expect(item.getByLabel('Day', { exact: true })).toHaveValue('2030-03-06');
  await item.getByLabel('Start time', { exact: true }).fill('16:00');
  await item.getByLabel('Price in dollars', { exact: true }).fill('350');
  await item.getByRole('button', { name: 'Book it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Booked: Wed, Mar 6, 2030 · 4:00 PM to 5:00 PM · $350.00.' })).toBeVisible();
  await expect(item.locator('summary')).toContainText('Booked Wed, Mar 6, 2030 · 4:00 PM to 5:00 PM · $350.00');
  expect(sql.rows(`select stage, price_cents, to_char(booked_for at time zone 'America/New_York', 'YYYY-MM-DD HH24:MI')
                   from public.messages where id = ${sql.literal(id)}`)).toEqual([['booked', '35000', '2030-03-06 16:00']]);

  // Bookings, under Events.
  await page.goto('/admin/#events');
  await page.getByRole('link', { name: 'Bookings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bookings', level: 1 })).toBeVisible();
  const booked = page.locator('[data-bind="bookings"] li.msg').filter({ hasText: name });
  await expect(booked).toContainText('Wed, Mar 6, 2030 · 4:00 PM to 5:00 PM');
  await booked.locator('summary').click();
  await expect(booked.locator('.msg-text')).toHaveText(`Field day for our school. ${u}`);
  forget(u);
});

/** The addresses an email to jun15's confirmed volunteers goes to: one per address, test addresses left out. */
function confirmedAddresses(slug) {
  const all = sql.rows(`select m.from_email from public.messages m join public.events e on e.id = m.event_id
                         where e.slug = ${sql.literal(slug)} and m.kind = 'volunteer' and m.volunteer_state = 'confirmed'`)
    .map((r) => r[0].toLowerCase());
  return [...new Set(all.filter((a) => !isTestAddress(a)))];
}

test('a volunteer confirmed, then Email the volunteers goes to the confirmed only', async ({ page, request, fakes }) => {
  page.on('dialog', (d) => d.accept());
  const u = unique();
  const yes = { name: `Tess Wake ${u}`, email: `tess.${u}@${FAKE_DOMAIN}` };
  const no = { name: `Rory Wake ${u}`, email: `rory.${u}@${FAKE_DOMAIN}` };
  await siteMessage(request, { kind: 'volunteer', event: 'jun15', details: { role: 'timers' }, message: `I can time. ${u}`, ...yes });
  await siteMessage(request, { kind: 'volunteer', event: 'jun15', details: { role: 'setup' }, message: '', ...no });
  await mailOwner(page, u);
  await page.goto('/admin/#event/jun15/volunteers');
  await expect(page.getByRole('link', { name: 'Volunteers', exact: true })).toHaveAttribute('aria-current', 'page');
  const timers = page.getByRole('region', { name: 'Timers' });
  const offer = timers.locator('li.vol').filter({ hasText: yes.name });
  await expect(offer).toContainText(`I can time. ${u}`);
  await expect(offer).toContainText('Offered');
  await offer.getByRole('radio', { name: 'Confirmed' }).check();
  await expect(page.getByRole('status').filter({ hasText: `${yes.name}: confirmed.` })).toBeVisible();
  await expect(timers.locator('li.vol').filter({ hasText: yes.name })).toContainText('Confirmed');
  await expect(page.locator('[data-bind="vol-counts"]')).toContainText('Timers confirmed');
  const expected = confirmedAddresses('jun15');
  expect(expected).toContain(yes.email);

  await page.getByRole('button', { name: 'Email the volunteers' }).click();
  const composer = page.getByRole('region', { name: 'Email the volunteers' });
  await expect(composer.getByRole('radio', { name: /^Confirmed \(/ })).toBeChecked();
  const subject = `Where to meet ${u}`;
  await composer.getByRole('textbox', { name: 'Subject' }).fill(subject);
  await composer.getByRole('textbox', { name: 'Message' }).fill('Meet at the lifeguard tower at 5:30.');
  await composer.getByRole('button', { name: 'Preview' }).click();
  await expect(composer.getByText(new RegExp(`^${expected.length} emails?, one to each address, for \\d+ offers?\\.`))).toBeVisible();
  // Step 34: the same slide to confirm as Email entrants. A tap on its knob sends nothing; dragging it past 90% sends.
  const knob = composer.getByRole('button', { name: new RegExp(`^Send ${expected.length} emails?$`) });
  await expect(composer.getByText(new RegExp(`^Slide to send ${expected.length} emails?$`))).toBeVisible();
  await knob.click();
  await page.waitForTimeout(500);
  expect((await fakes.emails()).filter((m) => m.subject === subject)).toEqual([]);
  const k = await knob.boundingBox();
  const t = await knob.locator('xpath=..').boundingBox();
  await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width - 2, k.y + k.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await fakes.emails()).filter((m) => m.subject === subject).length, { timeout: 30_000 }).toBe(expected.length);
  const mail = (await fakes.emails()).filter((m) => m.subject === subject);
  expect(mail.map((m) => [].concat(m.to).join().toLowerCase()).sort()).toEqual([...expected].sort());
  expect(mail.map((m) => [].concat(m.to).join())).not.toContain(no.email);
  expect(mail[0].text).toMatch(/You are getting this because you offered to volunteer at /);

  await page.goto('/admin/#email');
  await expect(page.locator('li.mail-item').filter({ hasText: subject }).first()).toContainText('To volunteers');
  forget(u);
});

test('@phone Reply on a phone', async ({ page, request, fakes }) => {
  const u = unique();
  const name = `Noa Tide ${u}`, email = `noa.${u}@${FAKE_DOMAIN}`;
  await siteMessage(request, { kind: 'contact', name, email, message: `Do you run in the rain? ${u}` });
  await signIn(page, 'owner');
  const item = await openMessage(page, name);
  await item.getByRole('button', { name: 'Reply', exact: true }).click();
  const form = item.getByRole('form', { name: `Reply to ${name}` });
  await form.getByRole('textbox', { name: 'Reply' }).fill(`Yes, unless there is lightning. ${u}`);
  await form.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Reply sent to ${email}.` })).toBeVisible();
  await expect(item.getByRole('list', { name: 'The thread' }).getByRole('listitem')).toHaveCount(2);
  expect((await fakes.emails()).filter((m) => [].concat(m.to).includes(email)).map((m) => m.subject)).toEqual(['Re: your message to Sunset Circuit']);
  forget(u);
});

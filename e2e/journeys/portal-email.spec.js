// Portal journey 6: emailing entrants with email on (the Resend fake): preview, a test, a send to the unpaid, one
// email per address, and the history's counts. With email off the composer still previews and says sending is off.
// Step 34: sending to many is the kit's slide to confirm, "Slide to send N emails": Enter on its knob or a drag past
// 90% sends, a tap only nudges it; a paused message goes on with Continue, and Stop asks in the kit's alert first.
import { randomBytes } from 'node:crypto';
import { test, expect, unique, signIn, adminCall, registerByApi, sql, secret, BASE } from '../support/fixtures.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';
import { isTestAddress } from '../../lib/email.js';

/** An owner whose own address can be emailed, so the test email reaches the fake (owner@example.com never would). */
async function mailOwner(page, u) {
  await signIn(page, 'owner');
  const email = `mae.${u}@${FAKE_DOMAIN}`;
  const made = await adminCall(page, 'staff', { name: `Mae Signal ${u}`, email, role: 'owner' });
  expect(made.status).toBe(201);
  await page.request.post('/api/admin/logout', { headers: { origin: BASE } });
  const temp = secret(made.data.temporary_password);
  const password = secret(`harbour ${randomBytes(9).toString('base64url')} light`);
  expect((await page.request.post('/api/admin/login', { data: { email, password: temp }, headers: { origin: BASE } })).status()).toBe(200);
  expect((await page.request.post('/api/admin/password', { data: { current: temp, new: password }, headers: { origin: BASE } })).status()).toBe(200);
  return email;
}

/** Drags the slide's knob to the end of its track, as a finger would. */
async function drag(page, knob) {
  const k = await knob.boundingBox();
  const t = await knob.locator('xpath=..').boundingBox();
  await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width - 2, k.y + k.height / 2, { steps: 12 });
  await page.mouse.up();
}
const emails = (n) => `${n} ${n === 1 ? 'email' : 'emails'}`;
const logged = (subject) => Number(sql.value(`select count(*) from public.email_log where subject = ${sql.literal(subject)}`));

/** The addresses the unpaid on an event would get an email at: one per address, test addresses left out. */
function unpaidAddresses(slug) {
  const all = sql.rows(`select g.contact_email from public.registrations g join public.events e on e.id = g.event_id
                         where e.slug = ${sql.literal(slug)} and g.payment_status = 'unpaid'`).map((r) => r[0].toLowerCase());
  return [...new Set(all.filter((a) => !isTestAddress(a)))];
}

test('email on: preview, a test to me, send to the unpaid, one email per address, and the history counts', async ({ page, request, fakes }) => {
  // The slide is the confirm: no browser dialog asks first.
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.type()); d.dismiss(); });
  const u = unique();
  const shared = `fam.${u}@${FAKE_DOMAIN}`;
  // Two sign-ups at one address get one email between them.
  await registerByApi(request, { event: 'jun15', email: shared, people: [{ name: `Jo Quill ${u}`, division: 'adult' }] });
  await registerByApi(request, { event: 'jun15', email: shared.toUpperCase(), people: [{ name: `Al Quill ${u}`, division: 'adult' }] });
  await registerByApi(request, { event: 'jun15', email: `solo.${u}@${FAKE_DOMAIN}`, people: [{ name: `Ty Quill ${u}`, division: 'adult' }] });
  const expected = unpaidAddresses('jun15');
  const me = await mailOwner(page, u);
  const subject = `Parking on the night ${u}`;

  await page.goto('/admin/#event/jun15');
  await page.getByRole('button', { name: 'Email entrants' }).click();
  const composer = page.getByRole('region', { name: 'Email entrants' });
  await composer.getByRole('radio', { name: /^Unpaid \(/ }).check();
  await composer.getByRole('textbox', { name: 'Subject' }).fill(subject);
  await composer.getByRole('textbox', { name: 'Message' }).fill('Park on 2nd Ave. The lot by the pier is closed.');
  await composer.getByRole('button', { name: 'Preview' }).click();
  await expect(composer.getByText(new RegExp(`^${expected.length} emails, one to each address, for \\d+ sign-ups\\.`))).toBeVisible();
  await expect(composer.getByText(/^Left out: \d+ test addresses, never emailed/)).toBeVisible();
  await expect(composer.getByText(`Subject: ${subject}`)).toBeVisible();

  // The test goes to me only.
  await composer.getByRole('button', { name: 'Send a test to me' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Test sent to ${me}.` })).toBeVisible();
  let mail = (await fakes.emails()).filter((m) => m.subject.includes(subject));
  expect(mail.map((m) => [[].concat(m.to).join(), m.subject])).toEqual([[me, `Test: ${subject}`]]);

  // The real send, from the keyboard: Enter on the slide's knob. One email per address, each on its own, and the
  // batches' progress until it is done.
  await expect(composer.getByText(`Slide to send ${emails(expected.length)}`)).toBeVisible();
  const knob = composer.getByRole('button', { name: `Send ${emails(expected.length)}` });
  await knob.focus();
  await page.keyboard.press('Enter');
  await expect(composer.getByText(new RegExp(`^(Sending|Done): \\d+ of ${emails(expected.length)} sent\\.$`))).toBeVisible();
  await expect.poll(async () => (await fakes.emails()).filter((m) => m.subject === subject).length, { timeout: 30_000 }).toBe(expected.length);
  await expect(composer.getByText(`Done: ${expected.length} of ${emails(expected.length)} sent.`)).toBeVisible();
  await expect(composer.getByRole('progressbar', { name: 'Emails tried so far' })).toHaveAttribute('value', String(expected.length));
  expect(dialogs).toEqual([]);
  mail = (await fakes.emails()).filter((m) => m.subject === subject);
  expect(mail.map((m) => [].concat(m.to)).every((to) => to.length === 1)).toBe(true);
  expect(mail.map((m) => m.to.toString().toLowerCase()).sort()).toEqual([...expected].sort());

  // The history: when, kind, subject and counts.
  await page.goto('/admin/#email');
  const row = page.getByRole('listitem').filter({ hasText: subject }).first();
  await expect(row).toContainText(`${expected.length} sent (${expected.length} emails)`);
  await row.getByText(subject, { exact: true }).click();
  for (const address of expected) await expect(row.getByText(new RegExp(`^${address.replace(/\./g, '\\.')}$`, 'i'))).toBeVisible();
  await page.getByRole('radio', { name: 'Tests' }).check();
  await expect(page.getByRole('listitem').filter({ hasText: `Test: ${subject}` }).first()).toBeVisible();
});

test('slide to send: a tap only nudges, a drag sends; a paused message goes on with Continue; Stop asks first', async ({ page, request, fakes }) => {
  const u = unique();
  const names = [`Ida Reef ${u}`, `Lou Reef ${u}`, `Mo Reef ${u}`];
  for (const [i, name] of names.entries()) {
    await registerByApi(request, { event: 'jun15', email: `reef${i}.${u}@${FAKE_DOMAIN}`, people: [{ name, division: 'adult' }] });
  }
  await mailOwner(page, u);
  await page.goto('/admin/#event/jun15');
  await page.getByRole('button', { name: 'Email entrants' }).click();
  const composer = page.getByRole('region', { name: 'Email entrants' });

  // Picked by hand: the three, ticked in the composer's own list.
  await composer.getByRole('radio', { name: /^Picked \(/ }).check();
  for (const name of names) await composer.getByRole('checkbox', { name: new RegExp(name) }).check();
  await expect(composer.getByText(/^3 sign-ups picked\./)).toBeVisible();
  const write = async (subject) => {
    await composer.getByRole('textbox', { name: 'Subject' }).fill(subject);
    await composer.getByRole('textbox', { name: 'Message' }).fill('The start moves to the pier.');
    await composer.getByRole('button', { name: 'Preview' }).click();
    await expect(composer.getByText(/^3 emails, one to each address, for 3 sign-ups\./)).toBeVisible();
    return composer.getByRole('button', { name: 'Send 3 emails' });
  };

  // A tap on the knob sends nothing. The first email meets Resend's daily limit: the message pauses, the rest queued.
  const first = `The pier start ${u}`;
  let knob = await write(first);
  await knob.click();
  await page.waitForTimeout(500);
  expect(logged(first)).toBe(0);
  expect((await request.post('/__fakes/resend/fail', { data: { names: ['daily_quota_exceeded'] } })).ok()).toBe(true);
  await drag(page, knob);
  await expect(composer.getByText(/^Paused, .*: 0 of 3 emails sent\.$/)).toBeVisible();
  expect(logged(first)).toBe(1);
  await expect(composer.getByText(/^The rest wait in the queue\. Sending can go on after /)).toBeVisible();

  // Continue: the batches go on until every one has gone.
  await composer.getByRole('button', { name: 'Continue' }).click();
  await expect(composer.getByText('Done: 3 of 3 emails sent.')).toBeVisible({ timeout: 30_000 });
  expect((await fakes.emails()).filter((m) => m.subject === first).length).toBe(3);

  // Stop: the kit's alert, Cancel first. Cancel changes nothing; Stop marks the rest not sent.
  const second = `The pier start, again ${u}`;
  knob = await write(second);
  expect((await request.post('/__fakes/resend/fail', { data: { names: ['daily_quota_exceeded'] } })).ok()).toBe(true);
  await knob.focus();
  await page.keyboard.press('Space');
  await expect(composer.getByText(/^Paused, .*: 0 of 3 emails sent\.$/)).toBeVisible();
  await composer.getByRole('button', { name: 'Stop' }).click();
  const alert = page.getByRole('alertdialog', { name: 'Stop this message?' });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole('button')).toHaveText(['Cancel', 'Stop']);
  await expect(alert.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await alert.getByRole('button', { name: 'Cancel' }).click();
  await expect(alert).toBeHidden();
  await expect(composer.getByRole('button', { name: 'Stop' })).toBeFocused();
  await composer.getByRole('button', { name: 'Stop' }).click();
  await alert.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stopped. 3 emails were not sent.' })).toBeVisible();
  await expect(composer.getByText('Stopped: 0 of 3 emails sent.')).toBeVisible();
  expect((await fakes.emails()).filter((m) => m.subject === second)).toEqual([]);

  // The history: the stopped message's counts as chips with their words.
  await page.goto('/admin/#email');
  const row = page.getByRole('listitem').filter({ hasText: second }).first();
  await expect(row).toContainText('0 sent');
  await expect(row).toContainText('3 not sent');
  await expect(row).toContainText('(3 emails)');
});

test('email off: the composer still previews, and says it cannot send', async ({ page, request, settings, fakes }) => {
  await settings({ email: false });
  // Someone to write to: the seed's sign-ups all have test addresses, which no email goes to.
  const u = unique();
  await registerByApi(request, { event: 'jun15', email: `jacket.${u}@${FAKE_DOMAIN}`, people: [{ name: `Jo Jacket ${u}`, division: 'adult' }] });
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await page.getByRole('button', { name: 'Email entrants' }).click();
  const composer = page.getByRole('region', { name: 'Email entrants' });
  await composer.getByRole('textbox', { name: 'Subject' }).fill('Weather update');
  await composer.getByRole('textbox', { name: 'Message' }).fill('Bring a jacket.');
  await composer.getByRole('button', { name: 'Preview' }).click();
  await expect(composer.getByText('Email is off, so this cannot be sent or tested. Nothing is saved.')).toBeVisible();
  await expect(composer.getByText('Subject: Weather update')).toBeVisible();
  await composer.getByRole('button', { name: 'Send a test to me' }).click();
  await expect(page.getByText(/^Email is off on this deployment: nothing was sent and nothing was saved\./).first()).toBeVisible();
  expect(await fakes.emails()).toEqual([]);
  expect(sql.value(`select count(*) from public.email_log where subject like '%Weather update'`)).toBe('0');
});

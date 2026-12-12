// Portal journey 6: emailing entrants with email on (the Resend fake): preview, a test, a send to the unpaid, one
// email per address, and the history's counts. With email off the composer still previews and says sending is off.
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

/** The addresses the unpaid on an event would get an email at: one per address, test addresses left out. */
function unpaidAddresses(slug) {
  const all = sql.rows(`select g.contact_email from public.registrations g join public.events e on e.id = g.event_id
                         where e.slug = ${sql.literal(slug)} and g.payment_status = 'unpaid'`).map((r) => r[0].toLowerCase());
  return [...new Set(all.filter((a) => !isTestAddress(a)))];
}

test('email on: preview, a test to me, send to the unpaid, one email per address, and the history counts', async ({ page, request, fakes }) => {
  page.on('dialog', (d) => d.accept());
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

  // The real send: one email per address, each on its own.
  await composer.getByRole('button', { name: `Send ${expected.length} emails` }).click();
  await expect.poll(async () => (await fakes.emails()).filter((m) => m.subject === subject).length, { timeout: 30_000 }).toBe(expected.length);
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

test('email off: the composer still previews, and says it cannot send', async ({ page, settings, fakes }) => {
  await settings({ email: false });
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

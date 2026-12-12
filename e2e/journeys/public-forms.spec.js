// Public journey 5: "Message the team", the booking request and the volunteer board. Each arrives in the portal's
// Messages and sends the team a notice when email is on; a filled honeypot is dropped.
import { test, expect, homeReady, unique, signIn, sql } from '../support/fixtures.js';

const TEAM = 'team@e2e.sunset-circuit.local';

test('message, booking and volunteer offer each arrive in Messages, with a team notice', async ({ page, fakes }) => {
  const u = unique();
  const names = { contact: `Gus Pilot ${u}`, booking: `Bea Keel ${u}`, volunteer: `Vic Rudder ${u}` };
  await page.goto('/');
  await homeReady(page);

  // Message the team (from the FAQ).
  await page.getByRole('button', { name: 'Message the team' }).click();
  const contact = page.getByRole('dialog', { name: 'Message the team' });
  await contact.getByRole('textbox', { name: 'Your name' }).fill(names.contact);
  await contact.getByRole('textbox', { name: 'Email' }).fill(`gus.${u}@example.com`);
  await contact.getByRole('textbox', { name: 'Your message' }).fill('Is there a bike rack near the start?');
  await contact.getByRole('button', { name: 'Send message' }).click();
  await expect(contact.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  await contact.getByRole('button', { name: 'Done' }).click();

  // Book the Circuit.
  await page.getByRole('group', { name: 'What are you planning?' }).getByRole('radio', { name: /^Gyms / }).check();
  await page.getByRole('textbox', { name: 'Date' }).fill('2030-09-21');
  await page.getByRole('textbox', { name: 'City' }).fill('Fernandina Beach');
  await page.getByRole('textbox', { name: 'Your name' }).fill(names.booking);
  await page.getByRole('textbox', { name: 'Email' }).fill(`bea.${u}@example.com`);
  await page.getByRole('button', { name: 'Request a quote' }).click();
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();

  // Take a volunteer spot on the featured event.
  const setup = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Setup', exact: true }) });
  await setup.getByRole('button', { name: 'Take a spot' }).click();
  await setup.getByRole('textbox', { name: 'Your name' }).fill(names.volunteer);
  await setup.getByRole('textbox', { name: 'Email' }).fill(`vic.${u}@example.com`);
  await setup.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${names.volunteer}, you are down for Setup on Jun 15.` })).toBeVisible();

  // A notice for each reached the team inbox, through the Resend fake.
  const notices = (await fakes.emails()).filter((m) => [].concat(m.to).includes(TEAM));
  for (const n of Object.values(names)) expect(notices.filter((m) => m.subject.includes(n)), n).toHaveLength(1);

  // And each is in the portal's Messages.
  await signIn(page, 'owner');
  await page.goto('/admin/#messages');
  const list = page.getByRole('region', { name: 'Messages' });
  for (const n of Object.values(names)) await expect(list.getByText(n)).toBeVisible();
  await expect(list.getByRole('listitem').filter({ hasText: names.booking })).toContainText('Booking');
  await expect(list.getByRole('listitem').filter({ hasText: names.volunteer })).toContainText('Volunteer');
});

test('with email off (no email settings, as on a preview) a message is still saved, and its team notice is recorded as skipped', async ({ page, settings, fakes }) => {
  await settings({ email: false });
  const name = `Opal Quay ${unique()}`;
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('button', { name: 'Message the team' }).click();
  const contact = page.getByRole('dialog', { name: 'Message the team' });
  await contact.getByRole('textbox', { name: 'Your name' }).fill(name);
  await contact.getByRole('textbox', { name: 'Email' }).fill('opal@example.com');
  await contact.getByRole('textbox', { name: 'Your message' }).fill('Do you run a winter series?');
  await contact.getByRole('button', { name: 'Send message' }).click();
  await expect(contact.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(await fakes.emails()).toEqual([]);
  expect(sql.rows(`
    select r.status, r.error_code from public.messages m
      join public.email_log l on l.message_id = m.id join public.email_log_recipients r on r.log_id = l.id
     where m.from_name = ${sql.literal(name)}`)).toEqual([['skipped', 'no_team_inbox']]);
});

test('a filled honeypot is dropped: nothing is saved or sent, and a person whose browser filled it can try again', async ({ page, fakes }) => {
  const name = `Trap Door ${unique()}`;
  const saved = () => Number(sql.value(`select count(*) from public.messages where from_name = ${sql.literal(name)}`));
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('button', { name: 'Message the team' }).click();
  const contact = page.getByRole('dialog', { name: 'Message the team' });
  await contact.getByRole('textbox', { name: 'Your name' }).fill(name);
  await contact.getByRole('textbox', { name: 'Email' }).fill('trap@example.com');
  await contact.getByRole('textbox', { name: 'Your message' }).fill('Buy cheap watches');
  // The trap is hidden from people and screen readers, so it has no role or visible name: found by its id.
  await page.locator('#ct-hp').evaluate((n) => { n.value = 'https://spam.example'; });
  await contact.getByRole('button', { name: 'Send message' }).click();
  await expect(contact.getByRole('alert')).toHaveText('Your message could not be sent. Press Send message again.');
  expect(saved()).toBe(0);
  expect(await fakes.emails()).toEqual([]);

  // The page cleared the trap and stopped reading it, so the second press goes through.
  await contact.getByRole('button', { name: 'Send message' }).click();
  await expect(contact.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(saved()).toBe(1);
});

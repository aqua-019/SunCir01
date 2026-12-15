// Public journeys 2 and 3: signing up through the four steps, and the refusals in the page's own words.
import { test, expect, homeReady, sql, unique, BASE } from '../support/fixtures.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';
import { eventCard, regDialog, fillSignUp, submitSignUp, withExtraEvent } from '../support/site.js';

const emailRows = (code) => sql.rows(`
  select r.status, coalesce(r.error_code, '') as code
    from public.email_log l
    join public.email_log_recipients r on r.log_id = l.id
    join public.registrations g on g.id = l.registration_id
   where g.pass_code = ${sql.literal(code)} and l.kind = 'pass'`);

test('one adult and one youth sign up and get a pass; the total is the fees; the pass email reaches Resend', { tag: '@phone' }, async ({ page, request, fakes }) => {
  const { events } = await (await request.get('/api/events')).json();
  const jun15 = events.find((e) => e.slug === 'jun15');
  const u = unique();
  const email = `quinn.${u}@${FAKE_DOMAIN}`;
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name: `Quinn Harbor ${u}` }, { name: `Milo Harbor ${u}`, youth: true }], email });

  // The review shows each fee and the total, worked out from the event's own fees.
  const d = regDialog(page);
  const total = jun15.fee_adult_cents + jun15.fee_youth_cents;
  await expect(d.locator('p', { hasText: 'Total' })).toContainText(`$${total / 100}`);
  await expect(d.getByText(`Pay $${total / 100} at check-in`)).toBeVisible();

  const code = await submitSignUp(page);
  expect(code).toMatch(/^SC-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await expect(d.getByText(`2 people registered for June Circuit`)).toBeVisible();
  await expect(d.getByText(`We also emailed this pass to ${email}.`)).toBeVisible();

  // Saved with the total the server priced, and the pass went to the Resend fake once, with the code in it.
  expect(sql.value(`select total_cents from public.registrations where pass_code = ${sql.literal(code)}`)).toBe(String(total));
  const sent = (await fakes.emails()).filter((m) => [].concat(m.to).includes(email));
  expect(sent).toHaveLength(1);
  expect(sent[0].text).toContain(code);
  expect(emailRows(code)).toEqual([['sent', '']]);
});

test('with email off the sign-up still succeeds and its pass email is recorded as skipped', async ({ page, settings, fakes }) => {
  await settings({ email: false });
  const u = unique();
  const email = `ivy.${u}@${FAKE_DOMAIN}`;
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'July Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name: `Ivy Marsh ${u}` }], email, photo: false });
  await expect(regDialog(page).getByText('Free', { exact: true })).toBeVisible();
  const code = await submitSignUp(page);

  await expect(regDialog(page).getByText(/We also emailed/)).toHaveCount(0);
  expect(await fakes.emails()).toEqual([]);
  expect(emailRows(code)).toEqual([['skipped', 'not_configured']]);
});

test.describe('refusals, in the page\'s own words', () => {
  test('a full event', async ({ page }) => {
    // From step 25 a full event's Register opens its waitlist: the page here was loaded while Sprint Heat still had
    // both its spots, and the server's own count refuses the sign-up.
    await page.route('**/api/events', async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      const jun29 = body.events.find((e) => e.slug === 'jun29');
      Object.assign(jun29, { going: 0, spots_left: jun29.capacity });
      await route.fulfill({ response: res, json: body });
    });
    await page.goto('/');
    await homeReady(page);
    await eventCard(page, 'Sprint Heat').getByRole('button', { name: 'Register' }).click();
    await fillSignUp(page, { people: [{ name: `Full Up ${unique()}` }], email: `full.${unique()}@example.com` });
    await regDialog(page).getByRole('button', { name: 'Register', exact: true }).click();
    await expect(regDialog(page).getByRole('alert')).toHaveText('This event is full.');
  });

  test('a draft the page still holds', async ({ page }) => {
    await withExtraEvent(page, { slug: 'sep14', name: 'September Circuit', event_date: '2030-09-14' });
    await page.goto('/');
    await homeReady(page);
    await eventCard(page, 'September Circuit').getByRole('button', { name: 'Register' }).click();
    await fillSignUp(page, { people: [{ name: `Early Bird ${unique()}` }], email: `early.${unique()}@example.com` });
    await regDialog(page).getByRole('button', { name: 'Register', exact: true }).click();
    await expect(regDialog(page).getByRole('alert')).toHaveText('That event is not on the schedule. Reload the page to see the current dates.');
  });

  test('a 2025 event, refused by the server even when the page thinks it is still ahead', async ({ page }) => {
    // The page's clock says May 2025, as on a phone whose date is wrong: the server's own date decides.
    await page.clock.setFixedTime(new Date('2025-05-10T12:00:00-04:00'));
    await withExtraEvent(page, { slug: 'may25', name: 'Spring Circuit', event_date: '2025-05-17' });
    await page.goto('/');
    await homeReady(page);
    await eventCard(page, 'Spring Circuit').getByRole('button', { name: 'Register' }).click();
    await fillSignUp(page, { people: [{ name: `Late Again ${unique()}` }], email: `late.${unique()}@example.com` });
    await regDialog(page).getByRole('button', { name: 'Register', exact: true }).click();
    await expect(regDialog(page).getByRole('alert')).toHaveText('This event has already taken place.');
  });

  test('the sign-up rate limit trips', async ({ request }) => {
    // 20 sign-ups per 10 minutes per connection (lib/ratelimit.js). Every valid try counts, saved or refused: these
    // go to the full event, so nothing is saved.
    const body = () => ({
      request_id: crypto.randomUUID(), event: 'jun29', people: [{ name: 'Rate Limit', division: 'adult' }],
      email: 'rate.limit@example.com', phone: '', news_opt_in: false, waiver_agreed: true, waiver_name: 'Rate Limit',
      guardian_confirmed: false, photo_permission: false, privacy_note: '', website: '',
    });
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await request.post('/api/register', { headers: { origin: BASE }, data: body() })).status());
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(409));
    const last = await request.post('/api/register', { headers: { origin: BASE }, data: body() });
    expect(last.status()).toBe(429);
    expect((await last.json()).error.code).toBe('rate_limited');
  });
});

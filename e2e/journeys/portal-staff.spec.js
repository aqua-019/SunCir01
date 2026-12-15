// Portal journey 2: staff are not offered the owners' tools, and every owner-only route refuses them. The list of
// routes comes from the portal's own route table, so a new owner-only route is covered without editing this file.
import { test, expect, signIn, adminCall, sql, BASE } from '../support/fixtures.js';
import { ROUTES } from '../../lib/admin/routes.js';

const OWNER_ONLY = Object.entries(ROUTES).filter(([, r]) => r.roles?.length === 1 && r.roles[0] === 'owner').map(([k]) => k);

test('staff are not offered the owners\' tools', async ({ page }) => {
  await signIn(page, 'staff');
  await page.goto('/admin/');
  const nav = page.getByRole('navigation', { name: 'Portal' });
  await expect(nav.getByRole('link', { name: 'Today' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New event' })).toHaveCount(0);
  // Step 23: Team and Email are under More, for owners only.
  await nav.getByRole('link', { name: 'More' }).click();
  const more = page.locator('[data-screen="more"]');
  await expect(more.getByRole('link', { name: /^Photos and video/ })).toBeVisible();
  await expect(more.getByRole('link', { name: /^Team/ })).toHaveCount(0);
  await expect(more.getByRole('link', { name: /^Email/ })).toHaveCount(0);

  await page.goto('/admin/#event/jun15');
  await expect(page.getByRole('heading', { name: 'June Circuit', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email entrants' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download CSV' })).toHaveCount(0);

  await page.goto('/admin/#event/jun15/details');
  await expect(page.getByRole('heading', { name: 'June Circuit', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveCount(0);

  await page.goto('/admin/#team');
  await expect(page.getByRole('heading', { name: 'Team', level: 1 })).toBeHidden();
  await page.goto('/admin/#media');
  await expect(page.getByRole('heading', { name: 'Photos and video', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear unfinished uploads' })).toHaveCount(0);
});

test('every owner-only route answers staff 403 forbidden', async ({ page }) => {
  expect(OWNER_ONLY.length).toBeGreaterThan(15);
  await signIn(page, 'staff');
  for (const key of OWNER_ONLY) {
    const [method, route] = key.split(' ');
    const r = method === 'GET'
      ? await page.request.get(`/api/admin/${route}?event=jun15&id=00000000-0000-0000-0000-000000000000`)
      : await page.request.post(`/api/admin/${route}`, { data: {}, headers: { origin: BASE } });
    expect(r.status(), key).toBe(403);
    expect((await r.json()).error.code, key).toBe('forbidden');
  }
});

test('within the shared routes, the owners\' parts refuse staff too', async ({ page }) => {
  await signIn(page, 'staff');
  const reg = sql.value(`select g.id from public.registrations g join public.events e on e.id = g.event_id
                          where e.slug = 'jun15' and g.payment_status = 'paid' order by g.created_at limit 1`);
  const comp = await adminCall(page, 'payment', { registration_id: reg, status: 'comp' });
  expect(comp.status).toBe(403);
  expect(comp.data.error.code).toBe('forbidden');
  const down = await adminCall(page, 'results/publish', { event: 'oct14', published: false });
  expect(down.status).toBe(403);
  const byHand = await adminCall(page, 'record/set', { challenge: 'run', name: 'Hand Set', value: 60, date: '2026-01-01' });
  expect(byHand.status).toBe(403);
});

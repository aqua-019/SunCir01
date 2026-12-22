// Portal journeys 1 and 8: a first sign-in with a temporary password and the forced change; and the Team screen:
// add a person, reset their password, deactivate them, and their session ends at once.
import { randomBytes } from 'node:crypto';
import { test, expect, unique, signIn, adminCall, secret, BASE } from '../support/fixtures.js';
import { signInOnPage, cancelThenDo } from '../support/portal.js';

const newPassword = () => secret(`tide ${randomBytes(9).toString('base64url')} pier`);
// These two show a temporary password on the screen, and a picture cannot be scrubbed: on CI their traces keep the
// page's text (scrubbed before upload, see scripts/scrub-artifacts.mjs) but no screenshots or screencast.
test.use({ screenshot: 'off', trace: { mode: 'on-first-retry', screenshots: false, snapshots: { dom: true, aria: true, screen: false } } });

const fresh = (browser) => browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, reducedMotion: 'reduce' });

test('a first sign-in with a temporary password must choose a new one before anything else', async ({ page, browser }) => {
  await signIn(page, 'owner');
  const u = unique();
  const email = `new.${u}@example.com`;
  const made = await adminCall(page, 'staff', { name: `Nell Buoy ${u}`, email, role: 'staff' });
  expect(made.status).toBe(201);
  const temp = secret(made.data.temporary_password);

  const ctx = await fresh(browser);
  const them = await ctx.newPage();
  await signInOnPage(them, { email, password: temp });
  await expect(them.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await expect(them.getByText('You signed in with a temporary password. Choose your own before you go on.')).toBeVisible();
  // Step 23: Sign out is under More, which they cannot reach yet; it is on this screen instead.
  await expect(them.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(them.getByRole('navigation', { name: 'Portal' })).toBeHidden();

  // Nothing else answers until the password is changed.
  const blocked = await them.request.get('/api/admin/overview');
  expect(blocked.status()).toBe(403);
  expect((await blocked.json()).error.code).toBe('password_change_required');

  await them.getByLabel('Current password', { exact: true }).fill(temp);
  await them.getByLabel('New password', { exact: true }).fill(newPassword());
  await them.getByRole('button', { name: 'Save new password' }).click();
  await expect(them.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  expect((await them.request.get('/api/admin/overview')).status()).toBe(200);
  await ctx.close();
});

test('team: add a person, reset their password, deactivate them; each ends their session at once', async ({ page, browser }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#team');
  const u = unique();
  const name = `Cass Mooring ${u}`;
  const email = `cass.${u}@example.com`;

  const add = page.locator('form', { has: page.getByRole('heading', { name: 'Add a person' }) });
  await add.getByRole('textbox', { name: 'Name' }).fill(name);
  await add.getByRole('textbox', { name: 'Email' }).fill(email);
  await add.getByRole('radio', { name: 'Staff' }).check();
  await add.getByRole('button', { name: 'Add to the team' }).click();
  await expect(page.getByRole('heading', { name: `Temporary password for ${name}` })).toBeVisible();
  const temp = secret((await page.getByRole('code').textContent()).trim());
  await page.getByRole('button', { name: 'Done' }).click();
  const person = page.getByRole('listitem').filter({ hasText: email });
  await expect(person).toContainText('Temporary password');

  // They sign in and choose their own password.
  const ctx = await fresh(browser);
  const them = await ctx.newPage();
  await signInOnPage(them, { email, password: temp });
  await them.getByLabel('Current password', { exact: true }).fill(temp);
  await them.getByLabel('New password', { exact: true }).fill(newPassword());
  await them.getByRole('button', { name: 'Save new password' }).click();
  await expect(them.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();

  // A reset signs them out everywhere at once.
  await page.getByRole('button', { name: 'Refresh' }).click();
  await cancelThenDo(page, person.getByRole('button', { name: 'Reset password' }), { title: `Give ${name} a new temporary password?`,
    line: 'Their current password stops working and every device they are signed in on is signed out.', yes: 'Reset password' });
  await expect(page.getByRole('heading', { name: `Temporary password for ${name}` })).toBeVisible();
  const temp2 = secret((await page.getByRole('code').textContent()).trim());
  expect(temp2).not.toBe(temp);
  await page.getByRole('button', { name: 'Done' }).click();
  expect((await them.request.get('/api/admin/me')).status()).toBe(401);
  await them.getByRole('button', { name: 'Refresh' }).click();
  await expect(them.getByRole('heading', { name: 'Team sign-in' })).toBeVisible();

  // Signed in again with the new temporary password; then deactivated, which also ends the session at once.
  await signInOnPage(them, { email, password: temp2 });
  await expect(them.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await cancelThenDo(page, person.getByRole('button', { name: 'Deactivate' }), { title: `Deactivate ${name}?`,
    line: 'They are signed out everywhere at once and cannot sign in until an owner re-activates them.', yes: 'Deactivate' });
  await expect(person).toContainText('Deactivated');
  const after = await them.request.get('/api/admin/me');
  expect(after.status()).toBe(401);
  expect((await after.json()).error.code).toBe('signed_out');
  await them.reload();
  await expect(them.getByRole('heading', { name: 'Team sign-in' })).toBeVisible();
  // And they cannot sign in again.
  await signInOnPage(them, { email, password: temp2 });
  await expect(them.getByRole('heading', { name: 'Team sign-in' })).toBeVisible();
  await expect(them.getByRole('alert')).toBeVisible();
  await ctx.close();
});

// Steps the team takes in the portal, by role and visible text.
import { expect } from './fixtures.js';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds a sign-up on the event screen by a name or pass code and opens it (one match opens by itself). */
export async function openSignUp(page, text, { firstName = text } = {}) {
  await page.getByRole('searchbox', { name: 'Find a sign-up' }).fill(text);
  // The sign-up's own button starts with its first person's name (after a ✓ once they are checked in).
  const toggle = page.getByRole('button', { name: new RegExp(`^(✓ )?${escape(firstName)}`) }).first();
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return toggle;
}

/** Signs in on the sign-in screen, as a person does. */
export async function signInOnPage(page, { email, password }) {
  await page.goto('/admin/');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/**
 * One of the portal's alerts (step 37: the kit's, in place of the browser's own box), cancelled and then done: `open`
 * is pressed, the alert asks `title` with `line` under it, Cancel first and with the focus; Cancel (or Escape) closes
 * it, sends nothing to the server and gives the focus back; then `open` again, and the action, `yes`, last.
 */
export async function cancelThenDo(page, open, { title, line, yes, by = 'Cancel' }) {
  const posts = [];
  const watch = (r) => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); };
  const alert = await asked(page, open, { title, line, yes });
  page.on('request', watch);
  if (by === 'Escape') await page.keyboard.press('Escape');
  else await alert.getByRole('button', { name: 'Cancel' }).click();
  await expect(alert).toBeHidden();
  await expect(open).toBeFocused();
  page.off('request', watch);
  expect(posts, `Cancel on "${title}" sends nothing`).toEqual([]);
  await asked(page, open, { title, line, yes });
  await alert.getByRole('button', { name: yes, exact: true }).click();
  await expect(alert).toBeHidden();
}

/** Presses `open` and checks the alert it opens (see cancelThenDo). Answers the alert. */
export async function asked(page, open, { title, line, yes }) {
  if (open) await open.click();
  const alert = page.getByRole('alertdialog', { name: title, exact: typeof title === 'string' });
  await expect(alert).toBeVisible();
  if (line) await expect(alert).toHaveAccessibleDescription(line);
  await expect(alert.getByRole('button')).toHaveText(['Cancel', yes]);
  await expect(alert.getByRole('button', { name: 'Cancel' })).toBeFocused();
  return alert;
}

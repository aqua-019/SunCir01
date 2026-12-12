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

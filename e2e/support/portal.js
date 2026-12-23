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

/**
 * Presses and holds a button (step 47: SCLOOK.hold, 0.9 seconds) with a finger where the browser has touch, else the
 * mouse, and lets go after `ms`. `slideOff`: the pointer leaves the button on the way.
 */
export async function holdOn(page, button, { ms = 1100, slideOff = false } = {}) {
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeEnabled();
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  if (!touch) {
    await button.hover();
    await page.mouse.down();
    if (slideOff) { await page.waitForTimeout(200); await page.mouse.move(2, 2, { steps: 4 }); }
    await page.waitForTimeout(ms);
    return page.mouse.up();
  }
  // Playwright has a tap and no long press, so the finger's own events are made in the page.
  await button.evaluate(async (b, [wait, off]) => {
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const at = (type, cx, cy) => new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, width: 40, height: 40, pressure: type === 'pointerup' ? 0 : 0.5, clientX: cx, clientY: cy });
    b.dispatchEvent(at('pointerdown', x, y));
    if (off) { await new Promise((ok) => setTimeout(ok, 200)); b.dispatchEvent(at('pointermove', x, y + 200)); }
    await new Promise((ok) => setTimeout(ok, wait));
    if (!b.isConnected) return;
    b.dispatchEvent(at('pointerup', x, off ? y + 200 : y));
    if (!off) b.click();
  }, [ms, slideOff]);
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

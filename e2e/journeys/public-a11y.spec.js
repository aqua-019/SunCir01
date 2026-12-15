// Step 21: the fixes for the problems e2e/a11y/known.json recorded until then. The results board's sideways scrollers
// take the keyboard, the page's dl lists hold only dt and dd pairs, and the portal's buttons are named with their
// visible words first. Axe checks every view as a whole (e2e/a11y/axe.spec.js); these check what each fix does.
import { test, expect, homeReady, signIn } from '../support/fixtures.js';
import { eventCard, regDialog, fillSignUp } from '../support/site.js';

/** Every dl in the scope whose children are not dt and dd pairs (directly, or each in a div of its own). */
const badLists = (scope) => scope.evaluateAll((lists) => lists.flatMap((dl) => [...dl.children].flatMap((kid) => {
  const pair = (el) => el.tagName === 'DT' || el.tagName === 'DD';
  if (pair(kid)) return [];
  if (kid.tagName === 'DIV' && kid.children.length && [...kid.children].every(pair)) return [];
  return [`${dl.className || 'dl'} > ${kid.tagName.toLowerCase()}${kid.className ? '.' + kid.className : ''}`];
})));

/** The outline an element draws with the keyboard's focus on it. */
const ring = (loc) => loc.evaluate((el) => { const s = getComputedStyle(el); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.outlineOffset}`; });

test('the results board scrolls sideways from the keyboard, each scroller named, with the page\'s focus ring', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await homeReady(page);
  const overall = page.getByRole('region', { name: 'Overall standings' });
  const tabs = page.getByRole('tablist', { name: 'Challenge' });
  const shown = tabs.getByRole('tab', { selected: true });
  const panel = page.getByRole('tabpanel', { name: await shown.textContent() });
  for (const box of [overall, panel]) {
    await expect(box).toHaveAttribute('tabindex', '0');
    await expect(box).toHaveClass(/(^| )res-x( |$)/);
  }
  await expect(overall.getByRole('table')).toBeVisible();

  // From the challenge's tab, Tab goes to its table and Shift+Tab back to the Overall standings: both in the tab order.
  await shown.focus();
  const tabRing = await ring(shown);
  await page.keyboard.press('Tab');
  await expect(panel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(overall).toBeFocused();
  expect(await ring(overall)).toBe(tabRing);
  expect(tabRing).toMatch(/^solid 3px rgb\(158, 197, 255\) 2px$/);

  // At 390 the standings are wider than the screen: the arrow keys scroll them.
  const scroll = () => overall.evaluate((el) => ({ left: el.scrollLeft, room: el.scrollWidth - el.clientWidth }));
  expect((await scroll()).room).toBeGreaterThan(0);
  expect((await scroll()).left).toBe(0);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await scroll()).left).toBeGreaterThan(0);

  // Choosing another challenge names the table after it.
  const next = tabs.getByRole('tab', { selected: false }).first();
  const name = await next.textContent();
  await next.click();
  await expect(page.getByRole('tabpanel', { name })).toHaveAttribute('tabindex', '0');
});

test('the top\'s facts are a list of dt and dd pairs, with Register now after it', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  expect(await badLists(page.locator('dl'))).toEqual([]);
  const board = page.locator('.board');
  await expect(board.locator('dl').getByRole('button')).toHaveCount(0);
  await expect(board.getByRole('button', { name: 'Register now' })).toBeVisible();
  await expect(board.getByRole('term')).toHaveText(['Next Circuit', 'Start', 'Where', 'Countdown', 'Entry']);
});

test('the sign-up review is a list of dt and dd pairs, each Change button inside its dd', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  // Up to the review (step 4); nothing is sent.
  const d = regDialog(page);
  await fillSignUp(page, { people: [{ name: 'Rowan Tidewell' }, { name: 'Ida Tidewell', youth: true }], email: 'rowan.tidewell@example.com' });
  const review = d.locator('dl.rev');
  expect(await badLists(d.locator('dl'))).toEqual([]);
  // The price box is after the list, and each Change button sits in the dd it changes, named as before.
  await expect(review.locator('.paybox')).toHaveCount(0);
  await expect(review.locator('dd').getByRole('button', { name: /^Change / })).toHaveCount(4);
  await expect(review.getByRole('button', { name: /^Change / })).toHaveCount(4);
  await review.getByRole('button', { name: 'Change who is coming' }).click();
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
});

test('the running order\'s buttons are named with their visible words first', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15/details');
  const remove = page.getByRole('button', { name: /^Remove line \d+$/ });
  await expect(remove.first()).toBeVisible();
  const n = await remove.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await expect(remove.nth(i)).toHaveText('Remove line');
    await expect(remove.nth(i)).toHaveAccessibleName(`Remove line ${i + 1}`);
  }
});

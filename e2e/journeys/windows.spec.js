// Step 31's journeys: the windows in the 0.6 look. Sign-up on a phone (WebKit as an iPhone) and on a computer
// (Chromium at 1440): the progress row's words, an error under its field, Change in place, and the done screen. The
// waitlist's error and its done screen. Every window closes by Escape and gives focus back to what opened it; the
// viewer moves by its arrow keys. The pay page's status chip in each state.
import { test, expect, homeReady, unique, registerByApi, routePayPal } from '../support/fixtures.js';
import { eventCard, regDialog } from '../support/site.js';

async function openHome(page) {
  await page.goto('/');
  await homeReady(page);
}

test('@phone sign-up: the progress row, an error under its field, Change in place, and the done screen', async ({ page }) => {
  await openHome(page);
  const register = eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' });
  await register.click();
  const d = regDialog(page);
  const phone = (page.viewportSize()?.width ?? 1440) <= 640;

  // The progress row: "Step 1 of 4" always; the steps' own words beside their numbers on a computer only.
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await expect(d.locator('.rail-s li.now')).toHaveCount(1);
  if (phone) await expect(d.locator('.rail-s li span').first()).toBeHidden();
  else await expect(d.locator('.rail-s li span').first()).toHaveText('Who is coming?');

  // Continue with no name: the error under the field, the field marked and described by it, and focus on it.
  await d.getByRole('button', { name: 'Continue' }).click();
  const name = d.getByLabel('Your name', { exact: true });
  const err = d.getByRole('alert');
  await expect(err).toHaveText('Add your name so we know who is coming.');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAttribute('aria-describedby', await err.getAttribute('id'));
  const fieldBox = await name.boundingBox(), errBox = await err.boundingBox();
  expect(errBox.y).toBeGreaterThan(fieldBox.y + fieldBox.height - 1);

  const who = `Wren Harbor ${unique()}`;
  await name.fill(who);
  await d.getByRole('button', { name: 'Continue' }).click();
  await expect(d.getByText('Step 2 of 4', { exact: true })).toBeVisible();
  await expect(d.locator('.rail-s li.done')).toHaveCount(1);
  await d.getByRole('button', { name: 'Continue' }).click();
  await expect(d.getByRole('alert')).toHaveText('Enter an email address so we can send your pass.');
  await expect(d.getByRole('textbox', { name: 'Email' })).toHaveAttribute('aria-invalid', 'true');
  await d.getByRole('textbox', { name: 'Email' }).fill(`wren.${unique()}@example.com`);
  await expect(d.getByRole('textbox', { name: 'Email' })).toHaveAttribute('aria-invalid', 'true'); // until Continue reads it again
  await d.getByRole('button', { name: 'Continue' }).click();
  await expect(d.getByText('Step 3 of 4', { exact: true })).toBeVisible();
  await expect(d.getByRole('alert')).toHaveCount(0);
  await d.getByRole('checkbox', { name: /I have read the waiver and agree/ }).check();
  await d.getByRole('checkbox', { name: /I give permission for photos/ }).check();
  await d.getByRole('textbox', { name: 'Type your full name to sign' }).fill(who);
  await d.getByRole('button', { name: 'Continue' }).click();
  await expect(d.getByText('Step 4 of 4', { exact: true })).toBeVisible();

  // Change goes back to that step in the same window, with what was typed kept, and Continue comes back to the review.
  await d.getByRole('button', { name: 'Change who is coming' }).click();
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await expect(d.getByLabel('Your name', { exact: true })).toHaveValue(who);
  for (const n of [2, 3, 4]) {
    await d.getByRole('button', { name: 'Continue' }).click();
    await expect(d.getByText(`Step ${n} of 4`, { exact: true })).toBeVisible();
  }
  // In the footer Back comes first and the step's own button last.
  const footer = d.locator('.dlg-f button');
  await expect(footer.first()).toHaveText('Back');
  await expect(footer.last()).toHaveText('Register');

  await d.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(d.getByRole('heading', { name: 'You are in.' })).toBeVisible();
  await expect(d.locator('.pass .pc')).toHaveText(/^SC-/);
  await expect(d.locator('.pass .pw')).toHaveText(who);
  await d.getByRole('button', { name: 'Done' }).click();
  await expect(d).toBeHidden();
});

test('the waitlist: an error under its field, then the done screen', async ({ page }) => {
  await openHome(page);
  await eventCard(page, 'Sprint Heat').getByRole('button', { name: 'Register' }).click();
  const d = page.getByRole('dialog', { name: 'Waitlist' });
  await expect(d.getByRole('heading', { name: 'This event is full' })).toBeVisible();
  const footer = d.locator('.dlg-f button');
  await expect(footer.last()).toHaveText('Join the waitlist');
  await d.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(d.getByRole('alert')).toBeVisible();
  await expect(d.locator('[aria-invalid="true"]')).toHaveCount(1);
  await d.getByRole('combobox', { name: 'Adults' }).selectOption('1');
  await d.getByRole('textbox', { name: 'Your name' }).fill(`Lark Tide ${unique()}`);
  await d.getByRole('textbox', { name: 'Email' }).fill(`lark.${unique()}@example.com`);
  await d.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(d.getByRole('heading', { name: "You're on the list" })).toBeVisible();
});

// Each window: how it opens, its name, and what should have focus again once Escape has closed it.
const WINDOWS = [
  { name: 'Sign-up', open: (page) => eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }) },
  { name: 'Waitlist', open: (page) => eventCard(page, 'Sprint Heat').getByRole('button', { name: 'Register' }) },
  { name: 'Message the team', open: (page) => page.getByRole('button', { name: 'Message the team' }) },
  { name: 'Privacy', open: (page) => page.getByRole('contentinfo').getByRole('button', { name: 'Privacy', exact: true }) },
  { name: 'Design notes', open: (page) => page.getByRole('contentinfo').getByRole('button', { name: 'Design notes', exact: true }) },
];
for (const w of WINDOWS) {
  test(`@phone ${w.name}: Escape closes the window and focus goes back to its button`, async ({ page }) => {
    await openHome(page);
    const opener = w.open(page);
    await opener.scrollIntoViewIfNeeded();
    await opener.click();
    const d = w.name === 'Sign-up' ? regDialog(page) : page.getByRole('dialog', { name: w.name });
    await expect(d).toBeVisible();
    await expect(d.locator('[data-title]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(d).toBeHidden();
    await expect(opener).toBeFocused();
  });
}

test('photo permission left unticked: the privacy window, closed by Escape, goes on to the review', async ({ page }) => {
  await openHome(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  const d = regDialog(page);
  await d.getByLabel('Your name', { exact: true }).fill(`Ash Reef ${unique()}`);
  await d.getByRole('button', { name: 'Continue' }).click();
  await d.getByRole('textbox', { name: 'Email' }).fill(`ash.${unique()}@example.com`);
  await d.getByRole('button', { name: 'Continue' }).click();
  await d.getByRole('checkbox', { name: /I have read the waiver and agree/ }).check();
  await d.getByRole('textbox', { name: 'Type your full name to sign' }).fill('Ash Reef');
  await d.getByRole('button', { name: 'Continue' }).click();
  const photo = page.getByRole('dialog', { name: 'Privacy concerns' });
  await expect(photo).toBeVisible();
  await expect(photo.locator('.dlg-f button').first()).toHaveClass(/\blk-clear\b/);
  await expect(photo.locator('.dlg-f button').last()).toHaveClass(/\blk-sun\b/);
  await page.keyboard.press('Escape');
  await expect(photo).toBeHidden();
  await expect(d.getByText('Step 4 of 4', { exact: true })).toBeVisible();
});

test('the viewer: the arrow keys move through the photos, Escape closes it and focus goes back', async ({ page }) => {
  await openHome(page);
  const { home: strip } = await (await page.request.get('/api/media')).json();
  test.skip(strip.length < 2, 'the seed has fewer than two photos on the home page');
  const opener = page.getByRole('button', { name: new RegExp(`^${strip[0].alt}`) }).first();
  await opener.scrollIntoViewIfNeeded();
  await opener.click();
  const d = page.getByRole('dialog', { name: 'Media viewer' });
  const count = d.locator('.dlg-k');
  await expect(count).toHaveText(new RegExp(`^1 of \\d+$`));
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText(new RegExp(`^2 of \\d+$`));
  await page.keyboard.press('ArrowLeft');
  await expect(count).toHaveText(new RegExp(`^1 of \\d+$`));
  await page.keyboard.press('ArrowLeft');
  await expect(count).not.toHaveText(new RegExp(`^1 of \\d+$`));
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await expect(opener).toBeFocused();
});

test('@phone the pay page: one status chip for each state', async ({ page, request }) => {
  const reg = await registerByApi(request, { event: 'jun15', people: [{ name: `Ivy Strand ${unique()}`, division: 'adult' }], email: `ivy.${unique()}@example.com` });
  // Payable: the button says it all, no chip.
  await page.goto(`/pay#${reg.pay_token}`);
  await expect(page.getByRole('button', { name: 'Pay $20 with PayPal' })).toHaveClass(/\blk-sun\b/);
  await expect(page.locator('.pay-chip')).toHaveCount(0);
  await expect(page.locator('.pay-tot')).toContainText('$20');

  // Declined: the "bad" chip with the message, and Try again.
  const paypal = await routePayPal(page, 'decline');
  await page.getByRole('button', { name: 'Pay $20 with PayPal' }).click();
  await expect(page.locator('.pay-msg.m-bad .pay-chip')).toBeVisible();
  await expect(page.locator('.pay-msg.m-bad')).toContainText('nothing was charged');

  // Still clearing: the "wait" chip.
  paypal.outcome = 'pending';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.pay-msg.m-wait .pay-chip')).toBeVisible();
  await expect(page.locator('.pay-msg.m-wait')).toContainText('PayPal is still clearing your payment.');

  // A token no sign-up has: the "bad" chip and no button.
  await page.goto('/');
  await page.goto(`/pay#${'0'.repeat(64)}`);
  await expect(page.locator('.pay-msg.m-bad .pay-chip')).toBeVisible();
  await expect(page.getByRole('button', { name: /with PayPal/ })).toHaveCount(0);
});

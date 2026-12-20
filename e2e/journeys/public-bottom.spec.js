// The home page's bottom half in the 0.6 look (step 30): the FAQ's search marks what matches and opens a question, the
// reel's player plays and pauses with Sound on, Book the Circuit sends with its new controls (the offer cards, who
// pays as segmented tabs, the extras' checkboxes, the estimate well), and Take a spot opens the role's form.
import { test, expect, homeReady } from '../support/fixtures.js';

const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test('the FAQ search marks every match, opens the questions it matches, and says so when nothing does', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  const faq = page.locator('#faq');
  const search = faq.getByRole('searchbox', { name: 'Search the questions' });
  await search.scrollIntoViewIfNeeded();
  await expect(search).toHaveAttribute('placeholder', 'parking, kids, refund');

  // A word: each match is marked, in the questions and in their answers, and a question that matches is open.
  await search.fill('park');
  const marks = faq.locator('mark');
  await expect(marks.first()).toBeVisible();
  for (const text of await marks.allTextContents()) expect(text.toLowerCase()).toBe('park');
  const where = faq.locator('details').filter({ has: page.getByText('where do I', { exact: false }) }).first();
  await expect(where).toHaveAttribute('open', '');
  expect(await marks.first().evaluate((m) => getComputedStyle(m).textDecorationLine)).toContain('underline');

  // Nothing matches: the line that says so, with the words searched for.
  await search.fill('zzqx');
  await expect(faq.getByText('No question matches "zzqx".')).toBeVisible();
  await expect(faq.locator('details')).toHaveCount(0);

  // Cleared, every question is back and closed; a tap opens one and a second tap closes it.
  await search.fill('');
  const first = faq.locator('details').first();
  await expect(first).not.toHaveAttribute('open', '');
  await first.locator('summary').click();
  await expect(first).toHaveAttribute('open', '');
  await first.locator('summary').click();
  await expect(first).not.toHaveAttribute('open', '');
});

test('the reel\'s player plays the set and pauses it, with Sound on', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  const play = page.getByRole('button', { name: 'Play the set' });
  await play.scrollIntoViewIfNeeded();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  const player = page.locator('[data-player]');
  await expect(player.locator('.wavebars i')).toHaveCount(7);
  // The volume: the kit's slider, with its value beside it.
  const volume = page.getByRole('slider', { name: 'Volume' });
  await expect(volume).toHaveClass(/lk-slider/);
  await volume.fill('30');
  await expect(player.locator('output')).toHaveText('30');

  await play.click();
  const pause = page.getByRole('button', { name: 'Pause the set' });
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(player).toHaveClass(/(^| )playing( |$)/);
  await pause.click();
  await expect(page.getByRole('button', { name: 'Play the set' })).toHaveAttribute('aria-pressed', 'false');
  await expect(player).not.toHaveClass(/(^| )playing( |$)/);
});

test('booking a Circuit sends with the new look: an offer card, who pays, an extra, the estimate', async ({ page }) => {
  const u = unique();
  await page.goto('/');
  await homeReady(page);
  const book = page.locator('#book');
  const offers = book.getByRole('group', { name: 'What are you planning?' });
  await offers.scrollIntoViewIfNeeded();

  // Nothing picked: the estimate asks for an offer.
  const estimate = book.locator('.est');
  await expect(estimate).toContainText('Pick what you are planning to see an estimate.');

  // An offer card: chosen, it has the coral ring.
  const gyms = offers.getByRole('radio', { name: /^Gyms / });
  await gyms.check();
  const card = offers.locator('label.pick:has(input:checked)');
  await expect(card).toHaveCount(1);
  expect(await card.evaluate((n) => getComputedStyle(n).boxShadow)).toMatch(/inset/);

  // Who pays, as segmented tabs; an extra, as a checkbox.
  const who = book.getByRole('group', { name: 'Who pays?' });
  await who.getByRole('radio', { name: 'Guests pay an entry fee when they register' }).check();
  await expect(estimate).toContainText('Covered by entry fees');
  const extras = book.getByRole('group', { name: 'Add to the day' });
  const extra = extras.getByRole('checkbox').first();
  await extra.check();
  await expect(extra).toHaveClass(/lk-check/);
  await expect(estimate.locator('.lk-num')).toBeVisible();

  // A field left empty: its error under it.
  await book.getByRole('button', { name: 'Request a quote' }).click();
  const err = book.getByRole('alert');
  await expect(err).toBeVisible();
  await expect(err.locator('svg')).toHaveCount(1);
  expect(await err.evaluate((n) => n.previousElementSibling && n.previousElementSibling.matches('.fld, fieldset'))).toBe(true);

  // Filled, it sends, and the done panel offers another (book.done.again).
  await book.getByRole('textbox', { name: 'Date' }).fill('2030-09-21');
  await book.getByRole('textbox', { name: 'City' }).fill('Fernandina Beach');
  await book.getByRole('textbox', { name: 'Your name' }).fill(`Bea Keel ${u}`);
  await book.getByRole('textbox', { name: 'Email' }).fill(`bea.${u}@example.com`);
  await book.getByRole('button', { name: 'Request a quote' }).click();
  await expect(book.getByRole('heading', { name: 'Request sent' })).toBeVisible();
  await expect(book.getByRole('button', { name: 'Start another request' })).toBeVisible();
});

test('Take a spot opens the role\'s form, with its name first', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  const setup = page.locator('#crew').getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Setup', exact: true }) });
  await setup.scrollIntoViewIfNeeded();
  const take = setup.getByRole('button', { name: 'Take a spot' });
  await expect(take).toHaveClass(/lk-ledge/);
  await take.click();
  await expect(setup.getByRole('textbox', { name: 'Your name' })).toBeFocused();
  await expect(setup.getByRole('textbox', { name: 'Email' })).toBeVisible();
  await expect(setup.getByRole('button', { name: 'Confirm' })).toBeVisible();
});

// Public journey 6: claiming an unclaimed result. The visitor who claims sees "Claimed · staff to confirm" (in page
// memory only); nobody else sees a change until the team assigns it in the portal.
import { test, expect, homeReady, unique, signIn, sql, BASE } from '../support/fixtures.js';

/** Shows Oct 14's Squat Jumps on the board, where the seed's unclaimed result is. */
async function showUnclaimed(page) {
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Oct 14' }).check();
  await page.getByRole('tablist', { name: 'Challenge' }).getByRole('tab', { name: 'Squat Jumps' }).click();
}

test('a claim shows to that visitor only, and assigning it in the portal names the result on the board', async ({ page, browser }) => {
  // The seed's one unclaimed result, unclaimed again if an earlier run assigned it.
  sql.run(`update public.results set name = null where name like 'Claimant %';
           update public.messages set status = 'done' where kind = 'claim';`);
  const name = `Claimant ${unique()}`;
  await showUnclaimed(page);
  const board = page.getByRole('region', { name: 'Results by challenge' });
  await expect(board.getByRole('row', { name: /Unknown Athlete Unclaimed/ })).toBeVisible();

  await board.getByRole('button', { name: 'Someone else' }).click();
  await board.getByRole('textbox', { name: 'Name to show' }).fill(name);
  await board.getByRole('button', { name: 'Claim', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: `Sent: ${name}. Staff confirm it before it shows for everyone.` })).toBeVisible();
  await expect(board.getByRole('row', { name: new RegExp(`${name} Claimed · staff to confirm`) })).toBeVisible();

  // Anyone else, and this visitor after a reload, still sees it unclaimed.
  const other = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  const visitor = await other.newPage();
  await showUnclaimed(visitor);
  const theirs = visitor.getByRole('region', { name: 'Results by challenge' });
  await expect(theirs.getByRole('row', { name: /Unknown Athlete Unclaimed/ })).toBeVisible();
  await expect(theirs.getByText('Claimed · staff to confirm')).toHaveCount(0);
  await showUnclaimed(page);
  await expect(board.getByText('Claimed · staff to confirm')).toHaveCount(0);

  // The team assigns it.
  await signIn(page, 'owner');
  await page.goto('/admin/#event/oct14/results');
  await page.getByRole('button', { name: `Assign to ${name}` }).click();
  await expect(page.getByRole('button', { name: `Assign to ${name}` })).toHaveCount(0);

  // Now everyone sees the name, with no Unclaimed tag.
  await showUnclaimed(visitor);
  await expect(theirs.getByRole('row', { name: new RegExp(`^\\d+ ${name} `) })).toBeVisible();
  await expect(theirs.getByText('Unclaimed', { exact: true })).toHaveCount(0);
  await other.close();
});

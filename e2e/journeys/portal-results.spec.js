// Portal journey 4: results typed as `1:18` and `78`, reps, publishing and seeing them on the public board, "Make it
// the record", and staff cannot take results down. Staff enter results on the night, so staff sign in.
import { test, expect, unique, signIn, sql, homeReady } from '../support/fixtures.js';
import { cancelThenDo } from '../support/portal.js';

const mss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

async function addResult(page, name, value) {
  await page.getByRole('combobox', { name: 'Name' }).fill(name);
  await page.getByRole('textbox', { name: /^(Time|Reps)$/ }).fill(value);
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^\\d+ ${name} `) })).toBeVisible();
}

test('results: times as 1:18 and 78, reps, publish to the board, make a record; staff cannot take them down', async ({ page, browser }) => {
  // Not published yet, so the journey publishes (an earlier run may have).
  sql.run(`update public.events set results_published_at = null, results_published_by = null where slug = 'nov08';`);
  const record = Number(sql.value(`select value from public.records where challenge = 'run'`));
  const u = unique();
  const [ada, bo, cy, dee, eli] = ['Ada', 'Bo', 'Cy', 'Dee', 'Eli'].map((n) => `${n} Tern ${u}`);

  await signIn(page, 'staff');
  await page.goto('/admin/#event/nov08/results');
  await expect(page.getByRole('heading', { name: 'Add a result · 400m Run' })).toBeVisible();

  // 1:18 and 78 are the same time: both show as 1:18 and share a place.
  await addResult(page, ada, '1:18');
  await addResult(page, bo, '78');
  const adaRow = page.getByRole('button', { name: new RegExp(`^(\\d+) ${ada} 1:18$`) });
  const boRow = page.getByRole('button', { name: new RegExp(`^(\\d+) ${bo} 1:18$`) });
  await expect(adaRow).toBeVisible();
  await expect(boRow).toBeVisible();
  const place = (await adaRow.textContent()).match(/^\d+/)[0];
  expect((await boRow.textContent()).match(/^\d+/)[0]).toBe(place);
  // A time one second better than the record.
  await addResult(page, cy, mss(record - 1));

  // Reps.
  await page.getByRole('group', { name: 'Challenge' }).getByRole('radio', { name: /^Pushups/ }).check();
  await expect(page.getByRole('heading', { name: 'Add a result · Pushups' })).toBeVisible();
  await addResult(page, dee, '40');
  await addResult(page, eli, '35');
  await expect(page.getByRole('button', { name: new RegExp(`^\\d+ ${dee} 40$`) })).toBeVisible();

  // Publish: on the public board at once, which opens on this event now it is the newest published.
  await cancelThenDo(page, page.getByRole('button', { name: /^Publish results \(\d+\)$/ }), { title: /^Put \d+ results of .+ on the site\?$/,
    line: 'They show on the site at its next load, and so does every change you save here after that.', yes: 'Publish' });
  await expect(page.getByText('Live on the site', { exact: true })).toBeVisible();
  // The strip under the event's name says so at once (step 52).
  await expect(page.getByRole('link', { name: 'Results live', exact: true })).toBeVisible();
  // Staff have no way to take them down.
  await expect(page.getByRole('button', { name: 'Take results down' })).toHaveCount(0);

  const ctx = await browser.newContext({ baseURL: page.url().replace(/\/admin.*$/, ''), ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  const visitor = await ctx.newPage();
  await visitor.goto('/');
  await homeReady(visitor);
  await expect(visitor.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Nov 8' })).toBeChecked();
  const standings = visitor.getByRole('region', { name: 'Overall standings' });
  for (const n of [ada, bo, cy, dee, eli]) await expect(standings.getByRole('rowheader', { name: n })).toBeVisible();

  // Make it the record: anyone on the team, from a named result on a published event that beats it.
  await page.getByRole('group', { name: 'Challenge' }).getByRole('radio', { name: /^400m Run/ }).check();
  await page.getByRole('button', { name: 'Make it the record' }).click();
  await expect(page.getByText(`The 400m Run record is now ${mss(record - 1)}, ${cy}`)).toBeVisible();
  expect(sql.rows(`select name, value::text from public.records where challenge = 'run'`)).toEqual([[cy, String(record - 1)]]);

  await visitor.reload();
  await homeReady(visitor);
  await expect(visitor.getByRole('region', { name: 'Records to beat' })).toContainText(`400m Run${mss(record - 1)}${cy}`);
  await ctx.close();
});

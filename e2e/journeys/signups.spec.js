// Step 25's journeys: the waitlist (joining on the site, the team's Waitlist part, Today's row when a spot is free,
// finding entries with the search, offering a spot and signing up through the offer's link, removing with Undo, the
// owners' export), the team's note on a sign-up (found by the search, shown on the door screen), and a new event made
// from an earlier one.
import { test, expect, unique, signIn, sql, homeReady, registerByApi, BASE } from '../support/fixtures.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';
import { eventCard, regDialog, fillSignUp, submitSignUp } from '../support/site.js';
import { openSignUp, cancelThenDo } from '../support/portal.js';

const waitDialog = (page) => page.getByRole('dialog', { name: 'Waitlist' });
/** Today's search box that shows (in the header on a computer), and what it found. */
const finder = (page) => page.getByRole('searchbox', { name: 'Find a person, pass code or message' }).filter({ visible: true });
const found = (page) => page.locator('[data-bind="found"]');
const TEAM = `team@${FAKE_DOMAIN}`;

/** A free event with one place, open, in December 2030 (after every seeded event, so never the featured one). */
function makeEvent(u, fields = {}) {
  const e = {
    slug: `wl-${u}`, name: `Tideline Circuit ${u}`, event_date: '2030-12-07', checkin_time: '15:00', start_time: '15:30',
    venue: 'Oceanfront Park', address: '429 1st St S', city: 'Jacksonville Beach, FL', kind: 'free', fee_adult_cents: 0,
    fee_youth_cents: 0, capacity: 1, status: 'open', challenges: '{run,pushups}', ...fields,
  };
  const cols = Object.keys(e);
  sql.run(`insert into public.events (${cols.join(', ')}) values (${cols.map((c) => sql.literal(e[c])).join(', ')});`);
  return e;
}

/** Joins an event's waitlist through POST /api/message, as the page does. Answers the status. */
async function joinByApi(request, { event, name, email, adults = 1, youth = 0 }) {
  const r = await request.post('/api/message', {
    headers: { origin: BASE },
    data: { request_id: crypto.randomUUID(), kind: 'waitlist', event, adults, youth, name, email, phone: '', news_opt_in: false, website: '' },
  });
  return r.status();
}

const entryRow = (email) => sql.rows(`
  select w.name, w.adults::text, w.youth::text, w.news_opt_in::text, w.phone, (w.offered_at is not null)::text, (w.signed_up_at is not null)::text
    from public.waitlist w where lower(w.email) = lower(${sql.literal(email)}) and w.removed_at is null`);

/** Signs in as someone else and opens the portal afresh (a new hash alone would keep the screen of the last one). */
async function switchTo(page, role, url) {
  await signIn(page, role);
  await page.goto('about:blank');
  await page.goto(url);
}

/** RFC 4180 fields: quotes doubled inside quoted fields, CRLF between rows. */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\r' && text[i + 1] === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}
async function downloadCsv(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const raw = Buffer.concat(await (await download.createReadStream()).toArray());
  return { name: download.suggestedFilename(), rows: parseCsv(raw.subarray(3).toString('utf8')) };
}

test('a full event: Register opens the waitlist; joining saves one entry, emails the person and the team; joining again changes nothing', { tag: '@phone' }, async ({ page, fakes }) => {
  const u = unique();
  const name = `Wren Coastal ${u}`;
  const email = `wren.${u}@${FAKE_DOMAIN}`;
  await page.goto('/');
  await homeReady(page);
  // Sprint Heat is full: its card keeps its Register button, which opens the waitlist and not the four steps.
  await eventCard(page, 'Sprint Heat').getByRole('button', { name: 'Register' }).click();
  const d = waitDialog(page);
  await expect(d.getByRole('heading', { name: 'This event is full' })).toBeVisible();
  await expect(regDialog(page)).toHaveCount(0);
  await expect(d.getByText('No payment and no waiver now. If a spot opens, you sign up as usual.')).toBeVisible();

  // Nothing typed: the page says what is missing, in the site document's words.
  await d.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(d.getByRole('alert')).toHaveText('Add your name.');

  await d.getByRole('combobox', { name: 'Adults' }).selectOption('2');
  await d.getByRole('combobox', { name: 'Youth' }).selectOption('1');
  await d.getByRole('textbox', { name: 'Your name' }).fill(name);
  await d.getByRole('textbox', { name: 'Email' }).fill(email);
  await d.getByRole('textbox', { name: /^Phone/ }).fill('904 555 0142');
  await d.getByRole('checkbox', { name: 'Send me news of the next events' }).check();
  await d.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(d.getByRole('heading', { name: "You're on the list" })).toBeVisible();
  await expect(d.getByText("You're on the waitlist for Sprint Heat. We'll email you if a spot opens.")).toBeVisible();
  expect(entryRow(email)).toEqual([[name, '2', '1', 'true', '904 555 0142', 'false', 'false']]);

  // The person's email, and one notice to the team inbox, which says who and how many but nothing more.
  const mine = (await fakes.emails()).filter((m) => [].concat(m.to).includes(email));
  expect(mine.map((m) => m.subject)).toEqual(["You're on the waitlist for Sprint Heat"]);
  expect(mine[0].text).toContain('2 adults, 1 youth');
  const notice = (await fakes.emails()).filter((m) => m.subject.includes(`Waitlist entry from ${name}`));
  expect(notice.map((m) => [].concat(m.to).join())).toEqual([TEAM]);

  // Joining again, with the address in capitals and another name: the first entry, unchanged, and no second email.
  await d.getByRole('button', { name: 'Done' }).click();
  await eventCard(page, 'Sprint Heat').getByRole('button', { name: 'Register' }).click();
  await d.getByRole('textbox', { name: 'Your name' }).fill(`Someone Else ${u}`);
  await d.getByRole('textbox', { name: 'Email' }).fill(email.toUpperCase());
  await d.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(d.getByRole('heading', { name: "You're on the list" })).toBeVisible();
  expect(entryRow(email)).toEqual([[name, '2', '1', 'true', '904 555 0142', 'false', 'false']]);
  expect((await fakes.emails()).filter((m) => [].concat(m.to).includes(email) || m.subject.includes('Waitlist entry from'))).toHaveLength(2);
});

test('before migration 0015 is applied the waitlist says it is not open yet', async ({ page }) => {
  await page.route('**/api/message', (route) => route.fulfill({ status: 503, json: { error: { code: 'waitlist_not_ready', message: "The waitlist isn't open yet. Try again soon." } } }));
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'Sprint Heat').getByRole('button', { name: 'Register' }).click();
  const d = waitDialog(page);
  await d.getByRole('textbox', { name: 'Your name' }).fill('Early Wren');
  await d.getByRole('textbox', { name: 'Email' }).fill('early.wren@example.com');
  await d.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(d.getByRole('alert')).toHaveText("The waitlist isn't open yet. Try again soon.");
});

test('the team offers a spot; the email\'s link opens sign-up, and signing up marks the entry signed up', async ({ page, request, fakes, browser }) => {
  const u = unique();
  const e = makeEvent(u);
  await registerByApi(request, { event: e.slug, email: `first.${u}@example.com`, people: [{ name: `First In ${u}`, division: 'adult' }] });
  const ada = { name: `Ada Shore ${u}`, email: `ada.${u}@${FAKE_DOMAIN}` };
  const bo = { name: `Bo Shore ${u}`, email: `bo.${u}@${FAKE_DOMAIN}` };
  expect(await joinByApi(request, { event: e.slug, ...ada, adults: 1, youth: 1 })).toBe(201);
  expect(await joinByApi(request, { event: e.slug, ...bo })).toBe(201);

  await signIn(page, 'staff');
  await page.goto(`/admin/#event/${e.slug}/waitlist`);
  await expect(page.getByText('No spots free, 2 waiting.', { exact: true })).toBeVisible();
  const adaRow = page.getByRole('listitem').filter({ hasText: ada.name });
  await expect(adaRow).toContainText('Waiting');
  await expect(adaRow).toContainText('1 adult, 1 youth');
  await expect(adaRow.getByRole('link', { name: ada.email })).toBeVisible();

  // A place comes free (the capacity goes up): Refresh says so.
  sql.run(`update public.events set capacity = 2 where slug = ${sql.literal(e.slug)};`);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('1 spot free, 2 waiting.', { exact: true })).toBeVisible();

  // Today says so too, and its row opens the Waitlist.
  await page.goto('/admin/#today');
  await page.getByRole('list', { name: 'What needs you' })
    .getByRole('link', { name: new RegExp(`^2 people on the waitlist for ${e.name}, and a spot is free`) }).click();
  await expect(page).toHaveURL(new RegExp(`#event/${e.slug}/waitlist$`));
  await expect(page.getByText('1 spot free, 2 waiting.', { exact: true })).toBeVisible();
  // The search finds them by name, in a Waitlist group of its own, and each opens the Waitlist.
  await page.goto('/admin/#today');
  await finder(page).fill(`shore ${u}`);
  await expect(found(page).getByRole('heading', { name: 'Waitlist' })).toBeVisible();
  const adaHit = found(page).getByRole('link', { name: new RegExp(`^${ada.name}`) });
  await expect(adaHit).toContainText('Waiting');
  await expect(found(page).getByRole('link', { name: new RegExp(`^${bo.name}`) })).toBeVisible();
  await adaHit.click();
  await expect(page).toHaveURL(new RegExp(`#event/${e.slug}/waitlist$`));
  await expect(adaRow).toContainText('Waiting');

  await page.getByRole('checkbox', { name: `Pick ${ada.name} to offer a spot` }).check();
  await cancelThenDo(page, page.getByRole('button', { name: 'Offer a spot to 1 person' }), { title: `Email 1 person a link to sign up for ${e.name}?`,
    line: 'Spots go first come, first served: the email does not hold a place.', yes: 'Offer a spot' });
  await expect(adaRow).toContainText('Spot offered');
  await expect(adaRow).toContainText(/spot offered .+ by Jordan Saltmarsh/);
  await expect(page.getByRole('listitem').filter({ hasText: bo.name })).toContainText('Waiting');
  expect(entryRow(ada.email)[0].slice(5)).toEqual(['true', 'false']);

  // The offer email: the event, "sign up soon", and the link to sign-up for this event.
  const offer = (await fakes.emails()).filter((m) => [].concat(m.to).includes(ada.email) && m.subject.startsWith('A spot opened'));
  expect(offer).toHaveLength(1);
  expect(offer[0].subject).toBe(`A spot opened for ${e.name}`);
  expect(offer[0].text).toMatch(/first come, first served/i);
  const link = offer[0].text.match(/https:\/\/\S+#signup\/[a-z0-9-]+/)[0];
  expect(link).toBe(`${BASE}/#signup/${e.slug}`);

  // Ada follows the link: sign-up opens for that event by itself, and she signs up as usual.
  const ctx = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  const visitor = await ctx.newPage();
  await visitor.goto(link);
  await expect(regDialog(visitor).getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await expect(visitor).toHaveURL(`${BASE}/`);
  await fillSignUp(visitor, { people: [{ name: ada.name }], email: ada.email, photo: true });
  const code = await submitSignUp(visitor);
  await ctx.close();

  expect(entryRow(ada.email)[0].slice(5)).toEqual(['true', 'true']);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(adaRow).toContainText('Signed up');
  await expect(adaRow).toContainText(`pass ${code}`);
  await expect(page.getByText('No spots free, 1 waiting.', { exact: true })).toBeVisible();
  // A signed-up entry cannot be picked for another offer.
  await expect(page.getByRole('checkbox', { name: `Pick ${ada.name} to offer a spot` })).toHaveCount(0);
});

test('remove with Undo in the toast; the export is for owners and holds every entry', async ({ page, request }) => {
  const u = unique();
  const e = makeEvent(u, { event_date: '2030-12-08' });
  await registerByApi(request, { event: e.slug, email: `full.${u}@example.com`, people: [{ name: `Full Up ${u}`, division: 'adult' }] });
  const cal = { name: `Cal Dune ${u}`, email: `cal.${u}@example.com` };
  const dee = { name: `Dee Dune ${u}`, email: `dee.${u}@example.com` };
  expect(await joinByApi(request, { event: e.slug, ...cal })).toBe(201);
  expect(await joinByApi(request, { event: e.slug, ...dee, adults: 2 })).toBe(201);

  await signIn(page, 'staff');
  await page.goto(`/admin/#event/${e.slug}/waitlist`);
  await expect(page.getByText('No spots free, 2 waiting.', { exact: true })).toBeVisible();
  // Staff do not export.
  await expect(page.getByRole('button', { name: 'Export the waitlist' })).toHaveCount(0);

  await page.getByRole('button', { name: `Remove ${cal.name} from the waitlist` }).click();
  const toast = page.getByRole('status').filter({ hasText: `Removed ${cal.name} from the waitlist.` });
  await expect(toast).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: cal.name })).toHaveCount(0);
  expect(entryRow(cal.email)).toEqual([]);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText(`Put ${cal.name} back on the waitlist.`)).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: cal.name })).toContainText('Waiting');
  expect(entryRow(cal.email)).toHaveLength(1);

  await page.getByRole('button', { name: `Remove ${dee.name} from the waitlist` }).click();
  await expect(page.getByText('No spots free, 1 waiting.', { exact: true })).toBeVisible();
  // The audit rows say what was done, to which entry, and never who.
  const details = sql.rows(`select details::text from public.audit_log where action in ('waitlist_removed', 'waitlist_restored')`).map((r) => r[0]).join(' ');
  expect(details).not.toContain(u);

  await switchTo(page, 'owner', `/admin/#event/${e.slug}/waitlist`);
  const csv = await downloadCsv(page, page.getByRole('button', { name: 'Export the waitlist' }));
  expect(csv.name).toMatch(new RegExp(`^sunset-circuit-${e.slug}-waitlist-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
  const [header, ...rows] = csv.rows;
  expect(header).toContain('Email');
  expect(rows.map((r) => r[header.indexOf('Name')])).toEqual([cal.name]);
  expect(rows[0][header.indexOf('Email')]).toBe(cal.email);
});

test('the team\'s note: saved with who and when, kept through Refresh while typed, found by search, on the door screen, in the owners\' export, never emailed', async ({ page, request, fakes }) => {
  const u = unique();
  const name = `Noa Reef ${u}`;
  const email = `noa.${u}@${FAKE_DOMAIN}`;
  await registerByApi(request, { event: 'jun15', email, people: [{ name, division: 'adult' }] });
  const words = `Needs the ramp at the north gate ${u}`;

  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, name);
  const box = page.getByRole('textbox', { name: 'Team note' });
  await expect(page.getByText('No note yet.')).toBeVisible();
  await box.fill(words);
  // Typed and not saved: the list refreshing keeps it, and nothing is saved yet.
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(box).toHaveValue(words);
  const noteOf = () => sql.value(`select coalesce(team_note, '') from public.registrations where lower(contact_email) = ${sql.literal(email)}`);
  expect(noteOf()).toBe('');

  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Note saved.' })).toBeVisible();
  await expect(page.getByText(/^Written .+ by Jordan Saltmarsh\.$/)).toBeVisible();
  expect(noteOf()).toBe(words);
  const audit = sql.rows(`select details::text from public.audit_log where action = 'registration_note' order by created_at desc limit 1`);
  expect(audit[0][0]).not.toContain('ramp');

  // Search finds it by the note's words, and its row carries the small mark.
  await page.getByRole('searchbox', { name: 'Find a sign-up' }).fill(`north gate ${u}`);
  const toggle = page.getByRole('button', { name: new RegExp(`^${name}`) }).first();
  await expect(toggle).toBeVisible();
  await expect(page.getByRole('row').filter({ has: toggle }).getByText('Note', { exact: true })).toBeVisible();

  // The pass email again (its first went a moment ago: the minute's wait is put behind it): the note is not in it.
  sql.run(`update public.email_log_recipients x set attempted_at = now() - interval '2 minutes', created_at = now() - interval '2 minutes'
             from public.email_log l join public.registrations g on g.id = l.registration_id
            where x.log_id = l.id and l.kind = 'pass' and lower(g.contact_email) = ${sql.literal(email)};`);
  await page.getByRole('button', { name: 'Email the pass again' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Pass emailed to ${email}.` })).toBeVisible();
  await expect.poll(async () => (await fakes.emails()).filter((m) => [].concat(m.to).includes(email)).length).toBeGreaterThan(1);
  for (const m of (await fakes.emails()).filter((x) => [].concat(x.to).includes(email))) {
    expect(m.text).not.toContain('ramp');
    expect(m.html || '').not.toContain('ramp');
  }

  // Today's search finds the sign-up by the note's words, marked Note (the words themselves are not shown).
  await page.goto('/admin/#today');
  await finder(page).fill(`ramp north ${u}`);
  const hit = found(page).getByRole('link', { name: new RegExp(`^${name}`) });
  await expect(hit).toContainText('Note');
  await expect(found(page)).not.toContainText('gate');
  // The door screen shows the note on the sign-up's card.
  await page.goto('/admin/#event/jun15/door');
  await page.getByRole('searchbox', { name: 'Find someone' }).fill(name);
  await expect(page.getByRole('article', { name })).toContainText(`Team note: ${words}`);

  // The owners' CSV has a Team note column.
  await switchTo(page, 'owner', '/admin/#event/jun15');
  const csv = await downloadCsv(page, page.getByRole('button', { name: 'Download CSV' }));
  const [header, ...rows] = csv.rows;
  const row = rows.find((r) => r[header.indexOf('Name')] === name);
  expect(row[header.indexOf('Team note')]).toBe(words);

  // Emptied, it is removed.
  await openSignUp(page, name);
  await page.getByRole('textbox', { name: 'Team note' }).fill('');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Note removed.' })).toBeVisible();
  expect(noteOf()).toBe('');
});

test('a new event from an earlier one: filled from it, without its date or sign-ups, saved as a draft', async ({ page }) => {
  const u = unique();
  const slug = `e2e-from-${u}`;
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15/details');
  await page.getByRole('button', { name: 'Make a new event from this one' }).click();
  await expect(page).toHaveURL(/#new-event$/);
  await expect(page.getByText('From June Circuit. Pick its date; change the rest here or on its Details once it is saved.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('June Circuit');
  await expect(page.getByRole('group', { name: 'Free, paid or hosted' }).getByRole('radio', { name: 'Paid' })).toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Capacity', exact: true })).toHaveValue('60');
  // The date and the web address are never copied: the date is the owner's, and the address follows it.
  const date = page.getByRole('textbox', { name: 'Date', exact: true });
  await expect(date).toHaveValue('');
  await expect(date).toBeFocused();
  await date.fill('2030-12-21');
  await expect(page.getByRole('textbox', { name: 'Web address', exact: true })).toHaveValue('dec21');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`June Circuit again ${u}`);
  await page.getByRole('textbox', { name: 'Web address', exact: true }).fill(slug);
  await page.getByRole('button', { name: 'Save the draft' }).click();
  await expect(page).toHaveURL(new RegExp(`#event/${slug}/details$`));

  const cols = `status, event_date::text, checkin_time::text, start_time::text, sunset_time::text, venue, address, city, kind,
    fee_adult_cents::text, fee_youth_cents::text, capacity::text, challenges::text, schedule::text`;
  const [made] = sql.rows(`select ${cols} from public.events where slug = ${sql.literal(slug)}`);
  const [from] = sql.rows(`select ${cols} from public.events where slug = 'jun15'`);
  expect(made.slice(0, 2)).toEqual(['draft', '2030-12-21']);
  // The running order is the same lines; the server writes a line with no note as note: null.
  const lines = (json) => JSON.parse(json).map(({ time, title, note }) => ({ time, title, note: note ?? null }));
  expect(made.slice(2, -1)).toEqual(from.slice(2, -1));
  expect(lines(made.at(-1))).toEqual(lines(from.at(-1)));
  expect(sql.value(`select count(*) from public.registrations g join public.events e on e.id = g.event_id where e.slug = ${sql.literal(slug)}`)).toBe('0');
});

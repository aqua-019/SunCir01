// The forms' questions and the waiver (step 15). Six journeys:
//   1. a T-shirt question (each person, one event) and a "how did you hear" question added in Editor Mode; a family
//      signs up; the event screen and the CSV show the answers; another event does not ask the T-shirt question;
//   2. booking and "Message the team" questions: the answers are in Messages and in the team's notice;
//   3. the waiver changes between two sign-ups (with the publish sheet's "I have read the new waiver"): each sign-up
//      keeps the words it accepted;
//   4. a tab opened before a publish that adds a required question still signs up, against the questions it showed;
//   5. a form sent from Editor Mode's preview says it is a preview and saves nothing;
//   6. @phone: every question type, on a family's sign-up.
// Every site version is removed before and after each test.
import { test, expect, sql, signIn, adminCall, unique, homeReady, registerByApi } from '../support/fixtures.js';
import { eventCard, regDialog, fillSignUp, submitSignUp } from '../support/site.js';
import { openSignUp } from '../support/portal.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

/** A version made from the default document (changed by `change`), saved and published through the API. */
async function publishDoc(page, change) {
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.default);
  if (change) change(doc);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: site.data.draft ? site.data.draft.updated_at : null });
  expect(saved.status, JSON.stringify(saved.data?.error || {})).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
  return doc;
}
const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
async function openEditor(page, sub = '') {
  await page.goto(`/admin/#editor${sub ? `/${sub}` : ''}`);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
}
const preview = (page) => page.getByTitle(/^Preview of the site/).contentFrame();

const SHIRT = { id: 'shirt', label: 'T-shirt size', type: 'choice', required: true, ask: 'person', people: 'everyone', events: ['jun15'],
  options: [{ id: 'size-s', label: 'S' }, { id: 'size-m', label: 'M' }, { id: 'size-l', label: 'L' }, { id: 'size-xl', label: 'XL' }] };

/** RFC 4180 fields: quotes doubled inside quoted fields, CRLF between rows. */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; } else if (c === '\r' && text[i + 1] === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

test('a T-shirt and a "how did you hear" question: a family answers, the event screen and the CSV show it, another event does not ask', async ({ page }) => {
  const u = unique();
  await signIn(page, 'owner');
  await publishDoc(page, (doc) => { doc.forms.signup.questions = [SHIRT]; });

  // The second question is added in Editor Mode: Add a question, Short answer, its words; then published.
  await openEditor(page, 'form-signup');
  // The questions are the list's own items: an open question's fields hold lists of their own (its options, the events).
  const questions = page.getByRole('list', { name: /: the questions, in the order they are asked$/ }).locator(':scope > li');
  await expect(questions).toHaveCount(1);
  await page.getByRole('button', { name: 'Add a question' }).click();
  await page.getByRole('dialog', { name: 'Add a question' }).getByRole('button', { name: /^Short answer/ }).click();
  await page.getByRole('textbox', { name: 'Question', exact: true }).last().fill('How did you hear about us?');
  await expect(questions).toHaveCount(2);
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish' });
  await expect(sheet.getByText('The waiver changed')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByText('Version 2 is live').first()).toBeVisible();

  // A family signs up for the June Circuit: a size each, and how they heard once.
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  const d = regDialog(page);
  await fillSignUp(page, {
    people: [{ name: `Rae Shirt ${u}` }, { name: `Kit Shirt ${u}`, youth: true }], email: `rae.${u}@example.com`,
    step1: async (dlg) => {
      // A required question left unanswered keeps the step, with its own message on the first one.
      await dlg.getByRole('button', { name: 'Continue' }).click();
      await expect(dlg.getByRole('alert')).toHaveText('Answer this question.');
      await expect(dlg.getByText('Step 1 of 4', { exact: true })).toBeVisible();
      await dlg.locator('.pp').nth(0).getByRole('group', { name: 'T-shirt size' }).getByRole('radio', { name: 'M', exact: true }).check();
      await dlg.locator('.pp').nth(1).getByRole('group', { name: 'T-shirt size' }).getByRole('radio', { name: 'S', exact: true }).check();
    },
    step2: async (dlg) => {
      await dlg.getByRole('textbox', { name: /^How did you hear about us\?/ }).fill('A friend at the gym');
    },
  });
  await expect(d.getByText('T-shirt size: M')).toBeVisible();
  await expect(d.getByText('T-shirt size: S')).toBeVisible();
  await expect(d.getByText('How did you hear about us?: A friend at the gym')).toBeVisible();
  const code = await submitSignUp(page);
  const saved = JSON.parse(sql.value(`select json_build_object('answers', g.answers, 'version', g.form_version, 'people', (select json_agg(n.answers order by n.seq) from public.entrants n where n.registration_id = g.id))
    from public.registrations g where g.pass_code = ${sql.literal(code)}`));
  expect(saved.version).toBe(2);
  expect(saved.answers).toEqual([{ id: 'how-did-you-hear-about-us', label: 'How did you hear about us?', type: 'short', value: 'A friend at the gym', shown: 'A friend at the gym' }]);
  expect(saved.people.map((a) => a[0].shown)).toEqual(['M', 'S']);

  // The July Circuit is not asked the T-shirt size; the other question is asked on every event.
  await page.getByRole('button', { name: 'Done' }).click();
  await eventCard(page, 'July Circuit').getByRole('button', { name: 'Register' }).click();
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await expect(d.getByRole('group', { name: 'T-shirt size' })).toHaveCount(0);
  await d.getByLabel('Your name', { exact: true }).fill(`Lou Shirt ${u}`);
  await d.getByRole('button', { name: 'Continue' }).click();
  await expect(d.getByRole('textbox', { name: /^How did you hear about us\?/ })).toBeVisible();

  // The event screen: the answers under the sign-up, each person's under their name, and the waiver it accepted.
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, `Rae Shirt ${u}`);
  const answers = page.getByRole('region', { name: 'Answers' });
  await expect(answers).toContainText('How did you hear about us?');
  await expect(answers).toContainText('A friend at the gym');
  await expect(answers.getByRole('heading', { name: `Kit Shirt ${u}`, level: 4 })).toBeVisible();
  await expect(page.getByText('Accepted the waiver of version 2')).toBeVisible();
  // The search finds a sign-up by an answer.
  await page.getByRole('searchbox', { name: 'Find a sign-up' }).fill('friend at the gym');
  await expect(page.getByRole('button', { name: new RegExp(`^Rae Shirt ${u}`) })).toBeVisible();

  // The CSV: a waiver version column, then a column per question; the sign-up's answer on each of its rows.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  const raw = Buffer.concat(await (await download.createReadStream()).toArray());
  const [header, ...rows] = parseCsv(raw.subarray(3).toString('utf8'));
  const col = (name) => header.indexOf(name);
  // The published form's questions come first, in its order (questions only other sign-ups were asked follow them).
  const w = col('Waiver version');
  expect(w).toBe(header.indexOf('Signed up (New York)') + 1);
  expect(header.slice(w + 1, w + 3)).toEqual(['T-shirt size', 'How did you hear about us?']);
  const family = rows.filter((r) => r[1] === code);
  expect(family.map((r) => [r[2], r[col('Waiver version')], r[col('T-shirt size')], r[col('How did you hear about us?')]])).toEqual([
    [`Rae Shirt ${u}`, '2', 'M', 'A friend at the gym'],
    [`Kit Shirt ${u}`, '2', 'S', 'A friend at the gym'],
  ]);
});

test('booking and "Message the team" answers arrive in Messages and in the team notice', async ({ page, fakes }) => {
  const u = unique();
  const names = { booking: `Bea Group ${u}`, contact: `Gus Time ${u}` };
  await signIn(page, 'owner');
  await publishDoc(page, (doc) => {
    doc.forms.booking.questions = [{ id: 'group-size', label: 'Expected group size', type: 'number', required: true, min: 1, max: 500 }];
    doc.forms.contact.questions = [{ id: 'best-time', label: 'Best time to reach you', type: 'choice', required: false,
      options: [{ id: 'morning', label: 'Morning' }, { id: 'afternoon', label: 'Afternoon' }, { id: 'evening', label: 'Evening' }] }];
  });
  await page.goto('/');
  await homeReady(page);

  // Book the Circuit: a number outside its range is refused in the page's words, then sent.
  await page.getByRole('group', { name: 'What are you planning?' }).getByRole('radio', { name: /^Gyms / }).check();
  await page.getByRole('textbox', { name: 'Date' }).fill('2030-09-21');
  await page.getByRole('textbox', { name: 'City' }).fill('Fernandina Beach');
  await page.getByRole('textbox', { name: 'Your name' }).fill(names.booking);
  await page.getByRole('textbox', { name: 'Email' }).fill(`bea.${u}@example.com`);
  const size = page.getByRole('textbox', { name: 'Expected group size' });
  await size.fill('0');
  await page.getByRole('button', { name: 'Request a quote' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Use a number from 1 to 500.' })).toBeVisible();
  await expect(size).toBeFocused();
  await size.fill('40');
  await page.getByRole('button', { name: 'Request a quote' }).click();
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();

  // Message the team, with its question answered.
  await page.getByRole('button', { name: 'Message the team' }).click();
  const contact = page.getByRole('dialog', { name: 'Message the team' });
  await contact.getByRole('textbox', { name: 'Your name' }).fill(names.contact);
  await contact.getByRole('textbox', { name: 'Email' }).fill(`gus.${u}@example.com`);
  await contact.getByRole('textbox', { name: 'Your message' }).fill('Can someone call me back?');
  await contact.getByRole('group', { name: /^Best time to reach you/ }).getByRole('radio', { name: 'Evening' }).check();
  await contact.getByRole('button', { name: 'Send message' }).click();
  await expect(contact.getByRole('heading', { name: 'Message sent' })).toBeVisible();

  // Each notice lists the answers, as asked.
  const notices = await fakes.emails();
  const booking = notices.find((m) => m.subject.includes(names.booking));
  const note = notices.find((m) => m.subject.includes(names.contact));
  expect(booking.text).toContain('Expected group size: 40');
  expect(note.text).toContain('Best time to reach you: Evening');
  expect(note.html).toContain('Best time to reach you');

  await page.goto('/admin/#messages');
  const messages = page.getByRole('region', { name: 'Messages' });
  // A message opens on a tap on its summary; its answers are under the message.
  const opened = async (name) => {
    const item = messages.getByRole('listitem').filter({ hasText: name });
    await item.locator('summary').click();
    return item.getByRole('region', { name: 'Answers' });
  };
  const bookingAnswers = await opened(names.booking);
  await expect(bookingAnswers).toContainText('Expected group size');
  await expect(bookingAnswers).toContainText('40');
  await expect(await opened(names.contact)).toContainText('Evening');
  expect(sql.value(`select form_version from public.messages where from_name = ${sql.literal(names.booking)}`)).toBe('1');
});

test('the waiver changes between two sign-ups: publishing asks for "I have read the new waiver", and each sign-up keeps its words', async ({ page, request }) => {
  const u = unique();
  const NEW = `Swimmers wear a bright cap, ${u}.`;
  await signIn(page, 'owner');
  await publishDoc(page);
  const before = await registerByApi(request, { event: 'jun15', email: `wren.${u}@example.com`, people: [{ name: `Wren Before ${u}`, division: 'adult' }] });

  // The full waiver is changed in Editor Mode. The publish sheet says so and waits for the tick.
  await openEditor(page, 'window-signup');
  await page.getByRole('textbox', { name: 'The full waiver', exact: true }).fill(NEW);
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish' });
  await expect(sheet.getByText('The waiver changed')).toBeVisible();
  const now = sheet.getByRole('button', { name: 'Publish now' });
  await expect(now).toBeDisabled();
  await sheet.getByRole('checkbox', { name: 'I have read the new waiver' }).check();
  await expect(now).toBeEnabled();
  await now.click();
  await expect(page.getByText('Version 2 is live').first()).toBeVisible();

  // The next sign-up is shown the new words, and accepts them.
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name: `Ash After ${u}` }], email: `ash.${u}@example.com` });
  const after = await submitSignUp(page);
  const waivers = sql.rows(`select pass_code, waiver_version, waiver_id from public.registrations where pass_code in (${sql.literal(before.pass_code)}, ${sql.literal(after)}) order by waiver_version`);
  expect(waivers.map((r) => r[1])).toEqual(['1', '2']);
  expect(waivers[0][2]).not.toBe(waivers[1][2]);

  // In the portal each sign-up names its version, and "Read it" shows the words it accepted.
  await page.goto('/admin/#event/jun15');
  for (const [name, version, has, hasNot] of [[`Wren Before ${u}`, 1, '[Full waiver text]', NEW], [`Ash After ${u}`, 2, NEW, '[Full waiver text]']]) {
    await openSignUp(page, name);
    await expect(page.getByText(`Accepted the waiver of version ${version}`)).toBeVisible();
    await page.getByRole('button', { name: 'Read it: the waiver this sign-up accepted' }).click();
    const w = page.getByRole('dialog', { name: 'The waiver they accepted' });
    await expect(w).toContainText(`Waiver, version ${version}`);
    await expect(w).toContainText(has);
    await expect(w).not.toContainText(hasNot);
    await w.getByRole('button', { name: 'Close' }).click();
    await expect(w).toBeHidden();
  }
});

test('a tab opened before a publish that adds a required question still signs up, against the questions it showed', async ({ page }) => {
  const u = unique();
  await signIn(page, 'owner');
  await publishDoc(page);
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name: `Ivy Open ${u}` }], email: `ivy.${u}@example.com` });

  // While the tab is open on step 4, the team publishes a required question.
  const EMERGENCY = { id: 'emergency', label: 'Emergency contact', type: 'short', required: true, ask: 'signup', events: [] };
  await publishDoc(page, (doc) => { doc.forms.signup.questions = [EMERGENCY]; });
  const code = await submitSignUp(page);
  expect(sql.rows(`select form_version, answers::text from public.registrations where pass_code = ${sql.literal(code)}`)).toEqual([['1', '[]']]);

  // A page drawn now asks it, and it must be answered.
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, {
    people: [{ name: `Ivy Later ${u}` }], email: `ivy2.${u}@example.com`,
    step2: async (d) => {
      await d.getByRole('button', { name: 'Continue' }).click();
      await expect(d.getByRole('alert')).toHaveText('Answer this question.');
      await expect(d.getByRole('textbox', { name: 'Emergency contact' })).toBeFocused();
      await d.getByRole('textbox', { name: 'Emergency contact' }).fill('Sam, 555 0100');
    },
  });
  const later = await submitSignUp(page);
  expect(JSON.parse(sql.value(`select json_build_object('v', form_version, 'a', answers) from public.registrations where pass_code = ${sql.literal(later)}`)))
    .toEqual({ v: 2, a: [{ id: 'emergency', label: 'Emergency contact', type: 'short', value: 'Sam, 555 0100', shown: 'Sam, 555 0100' }] });
});

test('a form sent from Editor Mode\'s preview says it is a preview, and nothing is saved', async ({ page }) => {
  const name = `Pia Preview ${unique()}`;
  await signIn(page, 'owner');
  await publishDoc(page);
  // A draft with a question on "Message the team": the preview shows the draft.
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.published.doc);
  doc.forms.contact.questions = [{ id: 'topic', label: 'What is it about?', type: 'short', required: false }];
  expect((await adminCall(page, 'site/draft', { doc, updated_at: null })).status).toBe(200);

  await openEditor(page, 'form-contact');
  await page.getByRole('button', { name: 'Show in the preview' }).click();
  const contact = preview(page).getByRole('dialog', { name: 'Message the team' });
  await expect(contact).toBeVisible();
  await contact.getByRole('textbox', { name: 'Your name' }).fill(name);
  await contact.getByRole('textbox', { name: 'Email' }).fill('pia@example.com');
  await contact.getByRole('textbox', { name: 'Your message' }).fill('Testing the preview.');
  await contact.getByRole('textbox', { name: /^What is it about\?/ }).fill('The new question');
  await page.evaluate(() => window.scrollBy(0, 200)); // the window's end, up from under Editor Mode's bottom bar
  await contact.getByRole('button', { name: 'Send message' }).click();
  await expect(contact.getByRole('alert')).toHaveText('This is a preview, so nothing was sent. Send it from the live page.');
  expect(sql.value(`select count(*) from public.messages where from_name = ${sql.literal(name)}`)).toBe('0');
});

test('every question type, on a family\'s sign-up', { tag: '@phone' }, async ({ page }) => {
  const u = unique();
  await signIn(page, 'owner');
  await publishDoc(page, (doc) => {
    doc.forms.signup.questions = [
      { ...SHIRT, options: SHIRT.options.slice(0, 3), events: [] },
      { id: 'swim', label: 'I can swim 50 metres', type: 'tick', required: true, ask: 'person', people: 'adults', events: [] },
      { id: 'born', label: 'Date of birth', type: 'date', required: true, ask: 'person', people: 'youth', events: [], from: '2010-01-01', to: '2026-12-31' },
      { id: 'club', label: 'Club or gym', type: 'short', required: false, ask: 'signup', events: [] },
      { id: 'notes', label: 'Anything we should know?', type: 'long', required: false, ask: 'signup', events: [] },
      { id: 'here-for', label: 'Which challenges are you here for?', type: 'choices', required: true, ask: 'signup', events: [],
        options: [{ id: 'run', label: 'Run' }, { id: 'push-ups', label: 'Push-ups' }, { id: 'squats', label: 'Squats' }, { id: 'plank', label: 'Plank' }] },
      { id: 'years', label: 'Years running', type: 'number', required: false, ask: 'signup', events: [], min: 0, max: 80 },
    ];
  });
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  const d = regDialog(page);
  await fillSignUp(page, {
    people: [{ name: `Mae Every ${u}` }, { name: `Ned Every ${u}`, youth: true }], email: `mae.${u}@example.com`,
    step1: async (dlg) => {
      const adult = dlg.locator('.pp').nth(0);
      const child = dlg.locator('.pp').nth(1);
      // The adult is asked the tick box, the child the date of birth, both the T-shirt size.
      await expect(child.getByRole('checkbox', { name: 'I can swim 50 metres' })).toHaveCount(0);
      await expect(adult.getByLabel('Date of birth')).toHaveCount(0);
      await adult.getByRole('group', { name: 'T-shirt size' }).getByRole('radio', { name: 'L', exact: true }).check();
      await child.getByRole('group', { name: 'T-shirt size' }).getByRole('radio', { name: 'S', exact: true }).check();
      await dlg.getByRole('button', { name: 'Continue' }).click();
      await expect(dlg.getByRole('alert')).toHaveText('Tick this box to go on.');
      await adult.getByRole('checkbox', { name: 'I can swim 50 metres' }).check();
      await child.getByLabel('Date of birth').fill('2008-05-01');
      await dlg.getByRole('button', { name: 'Continue' }).click();
      await expect(dlg.getByRole('alert')).toContainText('2010');
      await child.getByLabel('Date of birth').fill('2016-04-03');
    },
    step2: async (dlg) => {
      await dlg.getByRole('textbox', { name: /^Club or gym/ }).fill('Harbor Barbell');
      await dlg.getByRole('textbox', { name: /^Anything we should know\?/ }).fill('Ned is shy at first.\nHe loves the plank.');
      await dlg.getByRole('textbox', { name: /^Years running/ }).fill('seven');
      await dlg.getByRole('button', { name: 'Continue' }).click();
      await expect(dlg.getByRole('alert')).toHaveText('Choose at least one.');
      const here = dlg.getByRole('group', { name: 'Which challenges are you here for?' });
      await here.getByRole('checkbox', { name: 'Run' }).check();
      await here.getByRole('checkbox', { name: 'Plank' }).check();
      await dlg.getByRole('button', { name: 'Continue' }).click();
      await expect(dlg.getByRole('alert')).toHaveText('Use a whole number.');
      await dlg.getByRole('textbox', { name: /^Years running/ }).fill('7');
    },
  });
  await expect(d.getByText('Which challenges are you here for?: Run; Plank')).toBeVisible();
  await expect(d.getByText('I can swim 50 metres: yes')).toBeVisible();
  const code = await submitSignUp(page);

  const saved = JSON.parse(sql.value(`select json_build_object('answers', g.answers, 'people', (select json_agg(n.answers order by n.seq) from public.entrants n where n.registration_id = g.id))
    from public.registrations g where g.pass_code = ${sql.literal(code)}`));
  const values = (list) => Object.fromEntries(list.map((a) => [a.id, a.value]));
  expect(values(saved.answers)).toEqual({ club: 'Harbor Barbell', notes: 'Ned is shy at first.\nHe loves the plank.', 'here-for': ['run', 'plank'], years: 7 });
  expect(saved.people.map(values)).toEqual([{ shirt: 'size-l', swim: true }, { shirt: 'size-s', born: '2016-04-03' }]);
  expect(saved.answers.find((a) => a.id === 'here-for').shown).toBe('Run; Plank');
});

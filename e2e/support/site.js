// Steps a visitor takes on the public page, by role and visible text.
import { expect } from './fixtures.js';

/** The events list's card for an event, by its name. */
export const eventCard = (page, name) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

/** The sign-up dialog. */
export const regDialog = (page) => page.getByRole('dialog', { name: 'Register' });

/**
 * Goes through the four steps of sign-up in the open dialog and presses Register.
 * people: [{ name, youth }], the first is the person signing up. photo: tick photo permission (else the privacy
 * pop-up is skipped). step1 and step2 (step 15), if given, answer that step's questions in the dialog before Continue.
 * Answers nothing: the caller checks what the dialog then says.
 */
export async function fillSignUp(page, { people, email, photo = true, step1, step2 }) {
  const d = regDialog(page);
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  for (let i = 0; i < people.length; i++) {
    if (i > 0) await d.getByRole('button', { name: 'Add a child or family member' }).click();
    const box = d.getByLabel(i === 0 ? 'Your name' : `Name of person ${i + 1}`, { exact: true });
    await box.fill(people[i].name);
    const row = d.locator('.pp').nth(i);
    await row.getByRole('radio', { name: people[i].youth ? 'Youth' : 'Adult' }).check();
  }
  if (step1) await step1(d);
  await d.getByRole('button', { name: 'Continue' }).click();

  await expect(d.getByText('Step 2 of 4', { exact: true })).toBeVisible();
  await d.getByRole('textbox', { name: 'Email' }).fill(email);
  if (step2) await step2(d);
  await d.getByRole('button', { name: 'Continue' }).click();

  await expect(d.getByText('Step 3 of 4', { exact: true })).toBeVisible();
  await d.getByRole('checkbox', { name: /I have read the waiver and agree/ }).check();
  if (people.some((p) => p.youth)) await d.getByRole('checkbox', { name: /parent or legal guardian/ }).check();
  if (photo) await d.getByRole('checkbox', { name: /I give permission for photos/ }).check();
  await d.getByRole('textbox', { name: 'Type your full name to sign' }).fill(people[0].name);
  await d.getByRole('button', { name: 'Continue' }).click();
  if (!photo) {
    const ask = page.getByRole('dialog', { name: 'Privacy concerns' });
    await ask.getByRole('button', { name: 'Skip' }).click();
  }

  await expect(d.getByText('Step 4 of 4', { exact: true })).toBeVisible();
}

/** Presses Register on the last step and answers the pass code from the done screen. */
export async function submitSignUp(page) {
  const d = regDialog(page);
  await d.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(d.getByRole('heading', { name: 'You are in.' })).toBeVisible();
  const label = await d.getByRole('img', { name: /^Check-in code / }).getAttribute('aria-label');
  return label.replace('Check-in code ', '');
}

/**
 * Serves /api/events with one more event in it, copied from a listed one: what a page loaded before a change
 * (an event made a draft, a date gone by) still holds.
 */
export async function withExtraEvent(page, extra) {
  await page.route('**/api/events', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const like = body.events.find((e) => e.slug === 'jun15') || body.events[0];
    body.events.push({ ...like, going: 0, spots_left: like.capacity, volunteers: {}, schedule: [], ...extra });
    await route.fulfill({ response: res, json: body });
  });
}

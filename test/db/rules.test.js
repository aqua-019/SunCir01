// Rules the database functions hold, a sample of their refusals: each is refused with its code and changes nothing.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, lit, uid, actors, makeEvent, makeSignup, cleanup, refusal } from './helpers.js';

const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

after(cleanup);

test('date_passed: an event dated before today cannot be opened', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent({ status: 'draft', event_date: '2025-05-17' });
  assert.equal(await refusal(supabaseStore().updateEvent(owner, { slug: ev.slug, updatedAt: ev.updated_at, fields: { status: 'open' } })), 'date_passed');
  assert.equal(value(`select status from public.events where id = ${lit(ev.id)}`), 'draft');
});

test('has_signups: an event with sign-ups cannot go back to draft or change its kind', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  makeSignup(ev);
  const store = supabaseStore();
  assert.equal(await refusal(store.updateEvent(owner, { slug: ev.slug, updatedAt: ev.updated_at, fields: { status: 'draft' } })), 'has_signups');
  assert.equal(await refusal(store.updateEvent(owner, { slug: ev.slug, updatedAt: ev.updated_at, fields: { kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 } })), 'has_signups');
  assert.deepEqual(rows(`select status, kind from public.events where id = ${lit(ev.id)}`), [['open', 'paid']]);
});

test('payment_online: staff cannot change a sign-up PayPal marked paid; an owner can', { skip }, async () => {
  const { owner, staff } = actors();
  const ev = makeEvent();
  const s = makeSignup(ev, { status: 'paid', method: 'paypal', ref: `CAPTURE${uid().toUpperCase()}` });
  const store = supabaseStore();
  assert.equal(await refusal(store.setPayment(staff, { registrationId: s.id, status: 'unpaid', method: null, note: null })), 'payment_online');
  assert.deepEqual(rows(`select payment_status, payment_method from public.registrations where id = ${lit(s.id)}`), [['paid', 'paypal']]);
  // Marking paypal by hand, for a payment taken outside the site, stays open to staff.
  const hand = makeSignup(ev);
  const r = await store.setPayment(staff, { registrationId: hand.id, status: 'paid', method: 'paypal', note: 'Sent to the team account' });
  assert.equal(r.changed, true);
  const back = await store.setPayment(owner, { registrationId: s.id, status: 'unpaid', method: null, note: null });
  assert.equal(back.changed, true);
});

test('alt_required: a photo is never shown without alt text', { skip }, async () => {
  const { staff } = actors();
  const path = `media/site/dbt-${uid()}`;
  const url = `https://dbtest.public.blob.vercel-storage.com/${path}`;
  const id = value(`insert into public.media (kind, status, visible, storage, file_pathname, file_url, file_type, file_bytes,
                                              thumb_pathname, thumb_url, thumb_bytes, width, height, caption, uploaded_by)
    values ('photo', 'ready', false, 'blob', ${lit(`${path}.jpg`)}, ${lit(`${url}.jpg`)}, 'image/jpeg', 1000,
            ${lit(`${path}-thumb.jpg`)}, ${lit(`${url}-thumb.jpg`)}, 100, 800, 600, 'No alt text yet', ${lit(staff)}) returning id`);
  try {
    const store = supabaseStore();
    assert.equal(await refusal(store.mediaUpdate(staff, id, { visible: true })), 'alt_required');
    assert.equal(await refusal(store.mediaUpdate(staff, id, { visible: true, alt: '   ' })), 'alt_required');
    assert.equal(value(`select visible from public.media where id = ${lit(id)}`), 'f');
    // With alt text it shows.
    const r = await store.mediaUpdate(staff, id, { visible: true, alt: 'A test photo' });
    assert.equal(r.media.visible, true);
  } finally {
    rows(`delete from public.media where id = ${lit(id)}`);
  }
});

test('storage_full: an upload that would take the store past 95% is refused and makes nothing', { skip }, async () => {
  const { staff } = actors();
  const requestId = randomUUID();
  const used = Number(value('select public.admin_media_used_bytes()'));
  const upload = { requestId, event: null, kind: 'photo', fileType: 'image/jpeg', fileBytes: 5000, thumbBytes: 500, width: 800, height: 600, duration: null };
  // A store whose 95% line is just under what this upload would bring it to.
  const limit = Math.floor((used + 5500) / 0.95) - 2;
  assert.equal(await refusal(supabaseStore().mediaUpload(staff, upload, limit)), 'storage_full');
  assert.equal(value(`select count(*) from public.media where request_id = ${lit(requestId)}`), '0');
});

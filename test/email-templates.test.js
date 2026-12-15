import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passEmail, teamNotice, escapeHtml, formatUsd, dateShort, dateLong, clock, owedText, detailRows } from '../lib/email-templates.js';

const pass = (over = {}) => ({
  registration_id: '0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b',
  pass_code: 'SC-2345-6789-AFHK',
  contact_email: 'ana@sunsetfamily.org',
  total_cents: 3000,
  payment_status: 'unpaid',
  event: {
    id: 'e1', slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00',
    venue: 'Oceanfront Park', address: '429 1st St S', city: 'Jacksonville Beach, FL', kind: 'paid', status: 'open',
  },
  people: [{ name: 'Ana Ruiz', division: 'adult' }, { name: 'Leo Ruiz', division: 'youth' }],
  pass_email_sent: false,
  ...over,
});

test('escapeHtml', () => {
  assert.equal(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
});

test('small formatters', () => {
  assert.equal(formatUsd(3000), '$30');
  assert.equal(formatUsd(3050), '$30.50');
  assert.equal(formatUsd(285000), '$2,850');
  assert.equal(dateShort('2026-12-19'), 'Sat Dec 19');
  assert.equal(dateLong('2026-12-19'), 'Saturday, December 19, 2026');
  assert.equal(clock('15:30:00'), '3:30 pm');
  assert.equal(clock('09:05'), '9:05 am');
  assert.equal(owedText({ total_cents: 3000, payment_status: 'unpaid' }), 'Pay $30 at check-in');
  assert.equal(owedText({ total_cents: 0, payment_status: 'not_required' }), 'Free');
  assert.equal(owedText({ total_cents: 3000, payment_status: 'paid' }), 'Paid');
});

test('pass email: subject, the code on its own line, who, when, where, what is owed, next steps', () => {
  const t = passEmail(pass());
  assert.equal(t.subject, 'Your pass for December Circuit, Sat Dec 19');
  const lines = t.text.split('\n');
  assert.ok(lines.includes('SC-2345-6789-AFHK'), 'the code is a line of its own');
  assert.ok(t.text.includes('Ana Ruiz, adult'));
  assert.ok(t.text.includes('Leo Ruiz, youth'));
  assert.ok(t.text.includes('Saturday, December 19, 2026'));
  assert.ok(t.text.includes('Check-in from 3:30 pm, start at 4:00 pm'));
  assert.ok(t.text.includes('Oceanfront Park'));
  assert.ok(t.text.includes('429 1st St S, Jacksonville Beach, FL'));
  assert.ok(t.text.includes('Pay $30 at check-in'));
  assert.ok(t.text.includes('1. Your pass is in this email.'));
  assert.ok(t.text.includes('2. On the day, show this code. One scan checks in all 2 of you.'));
  assert.ok(t.text.includes('3. Your results post to the event page that night'));
  assert.ok(!t.text.includes('Reply to this email'));
  assert.ok(passEmail(pass(), { canReply: true }).text.includes('Questions? Reply to this email.'));
});

test('pass email: free events, and one person', () => {
  const t = passEmail(pass({ total_cents: 0, payment_status: 'not_required', people: [{ name: 'Ana Ruiz', division: 'adult' }] }));
  assert.ok(t.text.includes('  Free\n'));
  assert.ok(t.text.includes('One scan checks you in.'));
  assert.ok(!t.text.includes('checks in you'));
});

test('pass email html: light, escaped, works in dark mode, always with a text part', () => {
  const t = passEmail(pass({ people: [{ name: '<script>alert(1)</script>', division: 'adult' }], event: { ...pass().event, venue: 'Park & "Pier"' } }));
  assert.ok(t.text.length > 0);
  assert.ok(!t.html.includes('<script>'));
  assert.ok(t.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;, adult'));
  assert.ok(t.html.includes('Park &amp; &quot;Pier&quot;'));
  assert.ok(t.html.includes('<meta name="color-scheme" content="light dark">'));
  assert.ok(!/<link|@import|url\(|background(-color)?:|[^-]color:/i.test(t.html), 'no web fonts, tracking or colours of its own');
  // Step 24: the one image is the pass's QR code, attached inline, never fetched from anywhere.
  assert.deepEqual([...t.html.matchAll(/<img\b[^>]*>/g)].map((m) => /src="([^"]*)"/.exec(m[0])[1]), ['cid:pass-qr']);
  assert.ok(t.html.includes('SC-2345-6789-AFHK'));
});

test('pass email: CR and LF in a name never reach the subject', () => {
  const t = passEmail(pass({ event: { ...pass().event, name: 'December\r\nBcc: x@evil.test' } }));
  assert.ok(!/[\r\n]/.test(t.subject));
});

const notice = (over = {}) => ({
  id: 'm1',
  kind: 'booking',
  created_at: '2026-12-09T17:48:00Z',
  from_name: 'Dana Host',
  from_email: 'dana@acme-events.com',
  from_phone: null,
  body: 'Conferences in Tampa, Sat, Apr 10, 2027, about 120 people.',
  details: { what: 'conference', date: '2027-04-10', city: 'Tampa', people: 120, pay: 'host', extras: ['dj', 'drone'], estimate_cents: 235000 },
  event: null,
  pass_code: null,
  notice_sent_to: [],
  ...over,
});

test('team notice: subject per kind', () => {
  assert.equal(teamNotice(notice()).subject, '[Sunset Circuit] Booking request from Dana Host');
  assert.equal(teamNotice(notice({ kind: 'contact' })).subject, '[Sunset Circuit] Message from Dana Host');
  assert.equal(teamNotice(notice({ kind: 'volunteer' })).subject, '[Sunset Circuit] Volunteer offer from Dana Host');
  assert.equal(teamNotice(notice({ kind: 'privacy' })).subject, '[Sunset Circuit] Privacy note from Dana Host');
  assert.equal(teamNotice(notice({ from_name: 'Dana\r\nBcc: x@evil.test' })).subject, '[Sunset Circuit] Booking request from Dana Bcc: x@evil.test');
});

test('team notice: every field and the time in New York, in the text part', () => {
  const t = teamNotice(notice({ event: { id: 'e1', slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' } }));
  assert.ok(t.text.includes('Received: Wednesday, December 9, 2026 at 12:48 PM (New York time)'));
  assert.ok(t.text.includes('Name: Dana Host'));
  assert.ok(t.text.includes('Email: dana@acme-events.com'));
  assert.ok(t.text.includes('Phone: (not given)'));
  assert.ok(t.text.includes('Event: December Circuit, Sat Dec 19'));
  assert.ok(t.text.includes('Conferences in Tampa'));
  assert.ok(t.text.includes('What is planned: conference'));
  assert.ok(t.text.includes('Date: Saturday, April 10, 2027'));
  assert.ok(t.text.includes('About how many people: 120'));
  assert.ok(t.text.includes('Who pays: The host pays a flat fee, guests register free'));
  assert.ok(t.text.includes('Extras: dj, drone'));
  assert.ok(t.text.includes('Estimate the page showed: $2,350 (sample prices)'));
  assert.ok(t.text.includes('Press Reply to answer Dana Host at dana@acme-events.com.'));
});

test('team notice html: everything from a person is escaped', () => {
  const t = teamNotice(notice({ from_name: '<b>Dana</b>', body: '<img src=x onerror=alert(1)>\nsecond line', details: { city: '<i>Tampa</i>', custom: '"quoted"' } }));
  assert.ok(!/<b>Dana|<img|<i>Tampa/.test(t.html));
  assert.ok(t.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(t.html.includes('&lt;i&gt;Tampa&lt;/i&gt;'));
  assert.ok(t.html.includes('&quot;quoted&quot;'));
  assert.ok(t.text.includes('second line'));
});

test('detailRows: known fields first, then the rest by name', () => {
  assert.deepEqual(detailRows({ zeta: 1, role: 'timers', alpha: 'x' }), [['Role', 'timers'], ['alpha', 'x'], ['zeta', '1']]);
  assert.deepEqual(detailRows(null), []);
  assert.deepEqual(detailRows(['a']), []);
});

// ---------------------------------------------------------------- step 7: the pay link and the footer

const PAY_URL = `https://sunset-circuit.com/pay#${'ab'.repeat(32)}`;

test('pass email: "Pay now online" under What you owe, only for an unpaid sign-up given a link', () => {
  const t = passEmail(pass(), { payUrl: PAY_URL });
  assert.ok(t.text.includes(['What you owe', '  Pay $30 at check-in', `  Pay now online: ${PAY_URL}`, '', 'What happens next'].join('\n')));
  assert.ok(t.html.includes(`Pay now online: <a href="${PAY_URL}">sunset-circuit.com/pay</a>`), 'the address shown has no token');
  assert.ok(t.html.indexOf('Pay now online') > t.html.indexOf('What you owe') && t.html.indexOf('Pay now online') < t.html.indexOf('What happens next'));
  // No link: PayPal off or SITE_URL unset. Nothing else in the email changes.
  const off = passEmail(pass());
  assert.ok(!off.text.includes('Pay now online') && !off.html.includes('Pay now online') && !off.html.includes('/pay'));
  assert.equal(t.text.replace(`  Pay now online: ${PAY_URL}\n`, ''), off.text);
  assert.equal(t.subject, off.subject);
  for (const over of [{ payment_status: 'paid' }, { payment_status: 'comp' }, { payment_status: 'refunded' }, { total_cents: 0, payment_status: 'free' }]) {
    assert.ok(!passEmail(pass(over), { payUrl: PAY_URL }).text.includes('Pay now online'), over.payment_status);
  }
  for (const bad of ['javascript:alert(1)', 'http://sunset-circuit.com/pay#x', 'https://x.com/"><script>']) {
    assert.ok(!passEmail(pass(), { payUrl: bad }).text.includes('Pay now online'), bad);
  }
});

test('pass email: the footer names the event\'s own venue and city', () => {
  const tampa = passEmail(pass({ event: { ...pass().event, venue: 'Curtis Hixon Park', address: '600 N Ashley Dr', city: 'Tampa, FL' } }));
  const last = tampa.text.trim().split('\n').slice(-2);
  assert.deepEqual(last, ['Sunset Circuit', 'Curtis Hixon Park, Tampa, FL']);
  assert.ok(tampa.html.includes('Sunset Circuit · Curtis Hixon Park, Tampa, FL'));
  assert.ok(!tampa.text.includes('Oceanfront Park') && !tampa.html.includes('Jacksonville Beach'));
  const none = passEmail(pass({ event: { ...pass().event, venue: null, city: null } }));
  assert.ok(none.text.endsWith('Sunset Circuit\n'));
  assert.ok(!none.html.includes('Sunset Circuit · '));
});

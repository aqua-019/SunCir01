// The emails the site sends, as pure functions that return { subject, text, html }. No I/O and no clock: a time
// shown in an email comes from the row it is about.
//
// Every value that came from a person is HTML-escaped in the html part. The html is deliberately plain: no images,
// no tracking, no web fonts, and no colours of its own, so mail apps render it in their own light or dark theme.
// The one image is the pass email's QR code (step 24): a PNG attached inline (attachments, by its content id), since
// Gmail shows no data: image, with the pass code as its alt text. The plain-text part always goes with it.

import { oneLine } from './fields.js';
import { passQrPng, QR_SHOWN } from './qr.js';
import { CHALLENGES, isChallenge, formatValue } from './challenges.js';

const ZONE = 'America/New_York';
const SITE = 'Sunset Circuit';
export const SITE_URL = 'https://sunset-circuit.com';

export function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// 3000 -> "$30", 3050 -> "$30.50", 285000 -> "$2,850"
export function formatUsd(cents) {
  const c = Math.round(Number(cents) || 0);
  const whole = Math.trunc(c / 100).toLocaleString('en-US');
  const rest = Math.abs(c % 100);
  return '$' + whole + (rest ? '.' + String(rest).padStart(2, '0') : '');
}

function utcDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}

// "2026-12-19" -> "Saturday, December 19, 2026". A date column is a wall-clock date, so it is read as UTC.
export function dateLong(iso) {
  const d = utcDate(iso);
  return d ? d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '';
}

// "2026-12-19" -> "Sat Dec 19"
export function dateShort(iso) {
  const d = utcDate(iso);
  if (!d) return '';
  const p = (o) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
  return `${p({ weekday: 'short' })} ${p({ month: 'short' })} ${p({ day: 'numeric' })}`;
}

// "15:30:00" -> "3:30 pm"
export function clock(t) {
  const m = /^(\d{2}):(\d{2})/.exec(String(t ?? ''));
  if (!m) return '';
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
}

// A moment as the team reads it: "Wednesday, December 9, 2026 at 12:48 PM" in New York.
export function newYorkTime(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { timeZone: ZONE, dateStyle: 'full', timeStyle: 'short' }).format(d);
}

export function owedText(r) {
  const total = Number(r?.total_cents) || 0;
  if (r?.payment_status === 'paid') return 'Paid';
  if (r?.payment_status === 'unpaid' && total > 0) return `Pay ${formatUsd(total)} at check-in`;
  return 'Free';
}

// The three points the finished sign-up screen shows, worded for an email.
export function nextSteps(n) {
  return [
    'Your pass is in this email. Keep it: take a screenshot or write down the code.',
    n > 1 ? `On the day, show this code. One scan checks in all ${n} of you.` : 'On the day, show this code. One scan checks you in.',
    'Your results post to the event page that night, ready to beat next month.',
  ];
}

function division(d) {
  return d === 'youth' ? 'youth' : 'adult';
}

function whereLines(ev) {
  const venue = ev.venue || 'Venue to confirm';
  const street = [ev.address, ev.city].filter(Boolean).join(', ');
  return street ? [venue, street] : [venue];
}

function whenLine(ev) {
  const checkin = clock(ev.checkin_time);
  const start = clock(ev.start_time);
  if (checkin && start) return `Check-in from ${checkin}, start at ${start}`;
  if (start) return `Start at ${start}`;
  if (checkin) return `Check-in from ${checkin}`;
  return '';
}

// The page around every html part: one column, the reader's own colours.
function page(title, inner) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' +
    `<title>${escapeHtml(title)}</title></head>` +
    '<body style="margin:0;padding:24px 16px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">' +
    `<div style="max-width:560px;margin:0 auto">${inner}</div></body></html>`;
}

const H = 'style="margin:28px 0 8px;font-size:17px;line-height:1.3"';
const P = 'style="margin:0 0 4px"';

function lines(list) {
  return list.map((l) => `<p ${P}>${escapeHtml(l)}</p>`).join('');
}

// A pay link is shown only for a sign-up that is unpaid and owes something, and only an https address (or http on
// localhost) is used: the caller builds it from SITE_URL and the sign-up's pay token, when paying online is on.
export function payLinkFor(r, url) {
  if (r?.payment_status !== 'unpaid' || !(Number(r?.total_cents) > 0)) return null;
  const u = String(url ?? '');
  return /^https:\/\/[^\s<>"']+$/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[^\s<>"']*$/.test(u) ? u : null;
}

export const PAY_NOW = 'Pay now online';

// "Pay now online: <link>" in html: the address shown is the site and /pay, the link holds the whole address.
function payLine(url) {
  const shown = url.replace(/^https?:\/\//, '').replace(/#.*$/, '');
  return `<p ${P}>${PAY_NOW}: <a href="${escapeHtml(url)}">${escapeHtml(shown)}</a></p>`;
}

// The venue and city of the event, for the pass email's last line. Empty parts are left out.
export function placeLine(ev) {
  return [oneLine(ev?.venue), oneLine(ev?.city)].filter(Boolean).join(', ');
}

// ---------------------------------------------------------------- the pass email
// d is what public.pass_email_details returns. canReply adds a line about replying, for when EMAIL_REPLY_TO is set.
// payUrl is the sign-up's pay link (lib/pay/online.js payLink), or null: shown under "What you owe" while it is unpaid.
// From step 24 the html shows the pass code as a QR code above the code, and the answer carries attachments: the QR
// as an inline PNG (PASS_QR_ID), for sendEmail to send with it. The text part is as it was.
export const PASS_QR_ID = 'pass-qr';
export const PASS_QR_FILE = 'pass-qr.png';
export const qrAlt = (code) => `QR code for pass ${code}`;

export function passEmail(d, { canReply = false, payUrl = null } = {}) {
  const ev = d.event || {};
  const people = Array.isArray(d.people) ? d.people : [];
  const n = people.length || 1;
  const name = oneLine(ev.name) || SITE;
  const subject = `Your pass for ${name}, ${dateShort(ev.event_date)}`.replace(/, $/, '');
  const lead = `You are in. ${n} ${n > 1 ? 'people are' : 'person is'} registered for ${name} on ${dateLong(ev.event_date)}.`;
  const who = people.map((p) => `${oneLine(p.name)}, ${division(p.division)}`);
  const when = [name, dateLong(ev.event_date), whenLine(ev), ...whereLines(ev)].filter(Boolean);
  const owed = owedText(d);
  const steps = nextSteps(n);
  const code = oneLine(d.pass_code);
  const foot = canReply ? 'Questions? Reply to this email.' : '';
  const pay = payLinkFor(d, payUrl);
  const place = placeLine(ev);
  const qr = passQrPng(code);

  const text = [
    lead,
    '',
    'Your check-in pass:',
    '',
    code,
    '',
    'Who is coming',
    ...who.map((w) => '  ' + w),
    '',
    'When and where',
    ...when.map((w) => '  ' + w),
    '',
    'What you owe',
    '  ' + owed,
    ...(pay ? [`  ${PAY_NOW}: ${pay}`] : []),
    '',
    'What happens next',
    ...steps.map((s, i) => `  ${i + 1}. ${s}`),
    '',
    ...(foot ? [foot, ''] : []),
    SITE,
    ...(place ? [place] : []),
    '',
  ].join('\n');

  const html = page(subject,
    `<p style="margin:0 0 20px">${escapeHtml(lead)}</p>` +
    '<p style="margin:0;font-size:13px;letter-spacing:1px;text-transform:uppercase">Your check-in pass</p>' +
    (qr ? `<p style="margin:8px 0 0"><img src="cid:${PASS_QR_ID}" width="${QR_SHOWN}" height="${QR_SHOWN}" alt="${escapeHtml(qrAlt(code))}" style="display:block;width:${QR_SHOWN}px;height:${QR_SHOWN}px;border:0"></p>` : '') +
    `<p style="margin:4px 0 0;font-family:ui-monospace,Menlo,Consolas,'Courier New',monospace;font-size:24px;font-weight:700;letter-spacing:1px;white-space:nowrap">${escapeHtml(code)}</p>` +
    `<h2 ${H}>Who is coming</h2>${lines(who)}` +
    `<h2 ${H}>When and where</h2>${lines(when)}` +
    `<h2 ${H}>What you owe</h2>${lines([owed])}${pay ? payLine(pay) : ''}` +
    `<h2 ${H}>What happens next</h2><ol style="margin:0;padding-left:22px">${steps.map((s) => `<li style="margin:0 0 6px">${escapeHtml(s)}</li>`).join('')}</ol>` +
    (foot ? `<p style="margin:28px 0 0">${escapeHtml(foot)}</p>` : '') +
    `<p style="margin:28px 0 0;font-size:13px;opacity:.75">${SITE}${place ? ` · ${escapeHtml(place)}` : ''}</p>`);

  const attachments = qr
    ? [{ filename: PASS_QR_FILE, content: qr.toString('base64'), content_type: 'image/png', content_id: PASS_QR_ID }]
    : [];
  return { subject, text, html, attachments };
}

// ---------------------------------------------------------------- team notices
const KINDS = {
  contact: { title: 'Message', from: 'Message from' },
  booking: { title: 'Booking request', from: 'Booking request from' },
  volunteer: { title: 'Volunteer offer', from: 'Volunteer offer from' },
  privacy: { title: 'Privacy note', from: 'Privacy note from' },
  claim: { title: 'Result claim', from: 'Result claim from' },
};

const DETAIL_LABELS = {
  what: 'What is planned',
  date: 'Date',
  city: 'City',
  people: 'About how many people',
  pay: 'Who pays',
  extras: 'Extras',
  estimate_cents: 'Estimate the page showed',
  role: 'Role',
  source: 'Sent from',
  photo_permission: 'Photo permission',
  challenge: 'Challenge',
  value: 'Result',
  result_id: 'Result id',
};
const DETAIL_ORDER = Object.keys(DETAIL_LABELS);

function detailValue(key, v, details) {
  if (v == null || v === '') return '(not given)';
  if (key === 'challenge' && isChallenge(v)) return CHALLENGES[v].name;
  if (key === 'value' && isChallenge(details?.challenge) && Number.isInteger(v)) return formatValue(details.challenge, v);
  if (key === 'pay') return v === 'host' ? 'The host pays a flat fee, guests register free' : v === 'guest' ? 'Guests pay an entry fee' : String(v);
  if (key === 'estimate_cents') return formatUsd(v) + ' (sample prices)';
  if (key === 'date') return dateLong(v) || String(v);
  if (key === 'extras') return Array.isArray(v) ? (v.length ? v.join(', ') : 'None') : String(v);
  if (key === 'photo_permission') return v === true ? 'Given' : 'Not given';
  if (key === 'source') return v === 'signup' ? 'The photo-permission pop-up at sign-up' : String(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

// Every field in details, known ones first in a fixed order, then any others by name.
export function detailRows(details) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const keys = Object.keys(details);
  const known = DETAIL_ORDER.filter((k) => keys.includes(k));
  const other = keys.filter((k) => !DETAIL_ORDER.includes(k)).sort();
  return [...known, ...other].map((k) => [DETAIL_LABELS[k] || k, detailValue(k, details[k], details)]);
}

// The answers to the form's questions (step 15), as [question, answer] rows: the label as it was asked and the answer
// in words, "(not answered)" for one left empty. A long answer keeps its line breaks.
export function answerRows(answers) {
  return (Array.isArray(answers) ? answers : [])
    .filter((a) => a && typeof a === 'object' && typeof a.id === 'string')
    .map((a) => [oneLine(a.label) || a.id, typeof a.shown === 'string' && a.shown.trim() ? a.shown : '(not answered)']);
}

function answerTable(list) {
  return '<table role="presentation" style="border-collapse:collapse;margin:0">' +
    list.map(([a, b]) => `<tr><th scope="row" style="text-align:left;vertical-align:top;padding:3px 16px 3px 0;font-weight:600">${escapeHtml(a)}</th><td style="padding:3px 0;white-space:pre-wrap">${escapeHtml(b)}</td></tr>`).join('') +
    '</table>';
}

// m is what public.message_for_notice returns.
export function teamNotice(m) {
  const k = KINDS[m.kind] || { title: 'Message', from: 'Message from' };
  const name = oneLine(m.from_name) || 'someone';
  const subject = `[${SITE}] ${k.from} ${name}`;
  const ev = m.event;
  if (m.kind === 'claim') return claimNotice(m, k, subject);
  const rows = [
    ['Received', `${newYorkTime(m.created_at)} (New York time)`],
    ['Kind', k.title],
    ['Name', oneLine(m.from_name) || '(not given)'],
    ['Email', oneLine(m.from_email) || '(not given)'],
    ['Phone', oneLine(m.from_phone) || '(not given)'],
    ...(ev ? [['Event', `${oneLine(ev.name)}, ${dateShort(ev.event_date)}`]] : []),
    ...(m.pass_code ? [['Pass', oneLine(m.pass_code)]] : []),
  ];
  const details = detailRows(m.details);
  const answers = answerRows(m.answers);
  const body = String(m.body ?? '').trim();
  const reply = m.from_email ? `Press Reply to answer ${name} at ${oneLine(m.from_email)}.` : '';

  const text = [
    `${k.title} from the ${SITE} site.`,
    '',
    ...rows.map(([a, b]) => `${a}: ${b}`),
    '',
    'Message',
    body || '(none)',
    ...(answers.length ? ['', 'Answers', ...answers.map(([a, b]) => `${a}: ${b}`)] : []),
    ...(details.length ? ['', 'Details', ...details.map(([a, b]) => `${a}: ${b}`)] : []),
    '',
    ...(reply ? [reply, ''] : []),
  ].join('\n');

  const table = (list) =>
    '<table role="presentation" style="border-collapse:collapse;margin:0">' +
    list.map(([a, b]) => `<tr><th scope="row" style="text-align:left;vertical-align:top;padding:3px 16px 3px 0;font-weight:600;white-space:nowrap">${escapeHtml(a)}</th><td style="padding:3px 0">${escapeHtml(b)}</td></tr>`).join('') +
    '</table>';

  const html = page(subject,
    `<p style="margin:0 0 16px">${escapeHtml(k.title)} from the ${SITE} site.</p>` +
    table(rows) +
    `<h2 ${H}>Message</h2><p style="margin:0;white-space:pre-wrap">${escapeHtml(body || '(none)')}</p>` +
    (answers.length ? `<h2 ${H}>Answers</h2>${answerTable(answers)}` : '') +
    (details.length ? `<h2 ${H}>Details</h2>${table(details)}` : '') +
    (reply ? `<p style="margin:28px 0 0">${escapeHtml(reply)}</p>` : ''));

  return { subject, text, html };
}

// A claim on the public board: the event, the challenge, the result and the name it should carry. A claim has no
// email, phone or message, so the notice has no Reply line; the team assigns or dismisses it in the portal.
function claimNotice(m, k, subject) {
  const d = m.details && typeof m.details === 'object' ? m.details : {};
  const c = isChallenge(d.challenge) ? d.challenge : null;
  const ev = m.event;
  const rows = [
    ['Received', `${newYorkTime(m.created_at)} (New York time)`],
    ['Kind', k.title],
    ['Event', ev ? `${oneLine(ev.name)}, ${dateShort(ev.event_date)}` : '(not given)'],
    ['Challenge', c ? CHALLENGES[c].name : '(not given)'],
    ['Result', c && Number.isInteger(d.value) ? formatValue(c, d.value) : '(not given)'],
    ['Claimed name', oneLine(m.from_name) || '(not given)'],
  ];
  const next = 'Assign it or dismiss it on the event\'s Results screen in the team portal. Nothing shows on the site until the team assigns it.';
  const text = [`${k.title} from the ${SITE} site.`, '', ...rows.map(([a, b]) => `${a}: ${b}`), '', next, ''].join('\n');
  const table = '<table role="presentation" style="border-collapse:collapse;margin:0">' +
    rows.map(([a, b]) => `<tr><th scope="row" style="text-align:left;vertical-align:top;padding:3px 16px 3px 0;font-weight:600;white-space:nowrap">${escapeHtml(a)}</th><td style="padding:3px 0">${escapeHtml(b)}</td></tr>`).join('') +
    '</table>';
  const html = page(subject,
    `<p style="margin:0 0 16px">${escapeHtml(k.title)} from the ${SITE} site.</p>` + table +
    `<p style="margin:28px 0 0">${escapeHtml(next)}</p>`);
  return { subject, text, html };
}

// ---------------------------------------------------------------- messages to entrants (step 6)

// What one sign-up owes, as the pass block of a message to entrants says it.
export function owedLine(r) {
  const total = Number(r?.total_cents) || 0;
  switch (r?.payment_status) {
    case 'paid': return 'Paid';
    case 'unpaid': return total > 0 ? `Pay ${formatUsd(total)} at check-in` : 'Nothing to pay';
    case 'comp': return 'Nothing to pay';
    case 'refunded': return 'Refunded';
    default: return 'Free';
  }
}

// A link is made only from text that starts with https://. Punctuation that usually ends a sentence is left out of
// it, and so is a closing bracket with no opening one in the link.
const LINK = /https:\/\/[^\s<>"'`]+/g;

function trimLink(url) {
  let u = url;
  for (;;) {
    const last = u.slice(-1);
    if ('.,;:!?'.includes(last)) u = u.slice(0, -1);
    else if (last === ')' && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) u = u.slice(0, -1);
    else if (last === ']' && (u.match(/\[/g) || []).length < (u.match(/\]/g) || []).length) u = u.slice(0, -1);
    else return u;
  }
}

// Plain text as HTML: everything escaped, line breaks kept (the caller sets white-space:pre-wrap), and each
// https:// address a link.
export function linkify(text) {
  const s = String(text ?? '');
  let out = '';
  let at = 0;
  for (const m of s.matchAll(LINK)) {
    const url = trimLink(m[0]);
    if (url.length <= 'https://'.length) continue;
    out += escapeHtml(s.slice(at, m.index));
    out += `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`;
    at = m.index + url.length;
  }
  return out + escapeHtml(s.slice(at));
}

// "You are getting this because you signed up for December Circuit on Saturday, December 19, 2026."
export function whyLine(ev) {
  const name = oneLine(ev?.name) || SITE;
  const day = dateLong(ev?.event_date);
  return `You are getting this because you signed up for ${name}${day ? ` on ${day}` : ''}.`;
}

// One email of a message to an event's entrants, as one address gets it.
//   m: { subject, body, event: { name, event_date },
//        signups: [{ pass_code, total_cents, payment_status, people, pay_url }], includePass, canReply, test }
// The body is the owner's plain text as written. includePass adds, under it, each sign-up this address has on the
// event: who is on it, its pass code and what is owed, and for an unpaid one with a pay_url, "Pay now online: <link>".
// Every email ends with why it was sent, the team and the site.
export function eventMessage(m) {
  const subject = (m.test ? 'Test: ' : '') + oneLine(m.subject);
  const body = String(m.body ?? '').replace(/\r\n?/g, '\n').trim();
  const signups = m.includePass && Array.isArray(m.signups) ? m.signups : [];
  const why = m.why || whyLine(m.event);
  const foot = m.canReply ? 'Questions? Reply to this email.' : '';

  const blocks = signups.map((r) => ({
    code: oneLine(r.pass_code),
    who: (Array.isArray(r.people) ? r.people : []).map((p) => `${oneLine(p.name)}, ${division(p.division)}`),
    owed: owedLine(r),
    pay: payLinkFor(r, r.pay_url),
  }));
  const heading = blocks.length > 1 ? 'Your sign-ups' : 'Your sign-up';

  const text = [
    body,
    '',
    ...(blocks.length ? [
      heading,
      ...blocks.flatMap((b, i) => [
        ...(i ? [''] : []),
        `  Pass ${b.code}`,
        ...b.who.map((w) => '  ' + w),
        '  ' + b.owed,
        ...(b.pay ? [`  ${PAY_NOW}: ${b.pay}`] : []),
      ]),
      '',
    ] : []),
    '--',
    why,
    ...(foot ? [foot] : []),
    '',
    SITE,
    SITE_URL,
    '',
  ].join('\n');

  const passHtml = blocks.length
    ? `<h2 ${H}>${heading}</h2>` + blocks.map((b, i) =>
      `<div style="margin:${i ? '16px' : '0'} 0 0">` +
      `<p ${P}>Pass <span style="font-family:ui-monospace,Menlo,Consolas,'Courier New',monospace;font-weight:700;letter-spacing:1px;white-space:nowrap">${escapeHtml(b.code)}</span></p>` +
      lines(b.who) + lines([b.owed]) + (b.pay ? payLine(b.pay) : '') + '</div>').join('')
    : '';

  const html = page(subject,
    `<div style="margin:0;white-space:pre-wrap">${linkify(body)}</div>` +
    passHtml +
    '<hr style="margin:28px 0 12px;border:0;border-top:1px solid currentColor;opacity:.25">' +
    `<p style="margin:0 0 4px;font-size:13px;opacity:.75">${escapeHtml(why)}</p>` +
    (foot ? `<p style="margin:0 0 4px;font-size:13px;opacity:.75">${escapeHtml(foot)}</p>` : '') +
    `<p style="margin:12px 0 0;font-size:13px;opacity:.75">${SITE} · <a href="${SITE_URL}">${SITE_URL.replace('https://', '')}</a></p>`);

  return { subject, text, html };
}

// ---------------------------------------------------------------- the waitlist (step 25)

// "2 adults, 1 youth"
function waitingPeople(d) {
  const a = Number(d?.adults) || 0;
  const y = Number(d?.youth) || 0;
  return [a ? `${a} ${a === 1 ? 'adult' : 'adults'}` : '', y ? `${y} youth` : ''].filter(Boolean).join(', ') || '1 person';
}

// To the person who joined. d is what public.waitlist_join returns: { name, adults, youth, event }.
export function waitlistJoined(d, { canReply = false } = {}) {
  const ev = d.event || {};
  const name = oneLine(ev.name) || SITE;
  const subject = `You're on the waitlist for ${name}`;
  const lead = `You're on the waitlist for ${name}. We'll email you if a spot opens.`;
  const who = [waitingPeople(d)];
  const when = [name, dateLong(ev.event_date), whenLine(ev), ...whereLines(ev)].filter(Boolean);
  const next = 'If a spot opens, we email you a link to sign up. Spots go first come, first served, so sign up soon when it comes.';
  const foot = canReply ? 'Questions? Reply to this email.' : '';
  const place = placeLine(ev);

  const text = [
    lead,
    '',
    'Who is waiting',
    ...who.map((w) => '  ' + w),
    '',
    'When and where',
    ...when.map((w) => '  ' + w),
    '',
    'What happens next',
    '  ' + next,
    '',
    ...(foot ? [foot, ''] : []),
    SITE,
    ...(place ? [place] : []),
    '',
  ].join('\n');

  const html = page(subject,
    `<p style="margin:0 0 20px">${escapeHtml(lead)}</p>` +
    `<h2 ${H}>Who is waiting</h2>${lines(who)}` +
    `<h2 ${H}>When and where</h2>${lines(when)}` +
    `<h2 ${H}>What happens next</h2>${lines([next])}` +
    (foot ? `<p style="margin:28px 0 0">${escapeHtml(foot)}</p>` : '') +
    `<p style="margin:28px 0 0;font-size:13px;opacity:.75">${SITE}${place ? ` · ${escapeHtml(place)}` : ''}</p>`);

  return { subject, text, html };
}

// A spot opened. d: { name, event, url }: url is the page that opens sign-up for that event (lib/waitlist.js
// signupLink). An offer holds no place, and the email says so.
export function waitlistOffer(d, { canReply = false } = {}) {
  const ev = d.event || {};
  const name = oneLine(ev.name) || SITE;
  const subject = `A spot opened for ${name}`;
  const hi = oneLine(d.name) ? `Hi ${oneLine(d.name)},` : 'Hi,';
  const lead = `A spot opened for ${name} on ${dateLong(ev.event_date)}. You were on the waitlist, so you hear first.`;
  const go = 'Sign up here:';
  const url = /^https?:\/\/[^\s<>"']+$/.test(String(d.url ?? '')) ? String(d.url) : SITE_URL;
  const soon = 'Spots go first come, first served, and this email does not hold a place for you. Sign up soon.';
  const when = [name, dateLong(ev.event_date), whenLine(ev), ...whereLines(ev)].filter(Boolean);
  const foot = canReply ? 'Questions? Reply to this email.' : '';
  const place = placeLine(ev);

  const text = [
    hi,
    '',
    lead,
    '',
    `${go} ${url}`,
    '',
    soon,
    '',
    'When and where',
    ...when.map((w) => '  ' + w),
    '',
    ...(foot ? [foot, ''] : []),
    SITE,
    ...(place ? [place] : []),
    '',
  ].join('\n');

  const html = page(subject,
    `<p style="margin:0 0 12px">${escapeHtml(hi)}</p>` +
    `<p style="margin:0 0 16px">${escapeHtml(lead)}</p>` +
    `<p style="margin:0 0 16px">${escapeHtml(go)} <a href="${escapeHtml(url)}">${escapeHtml(url.replace(/^https?:\/\//, ''))}</a></p>` +
    `<p style="margin:0 0 4px;font-weight:600">${escapeHtml(soon)}</p>` +
    `<h2 ${H}>When and where</h2>${lines(when)}` +
    (foot ? `<p style="margin:28px 0 0">${escapeHtml(foot)}</p>` : '') +
    `<p style="margin:28px 0 0;font-size:13px;opacity:.75">${SITE}${place ? ` · ${escapeHtml(place)}` : ''}</p>`);

  return { subject, text, html };
}

// To the team inbox when someone joins a waitlist. d is what public.waitlist_join returns.
export function waitlistNotice(d) {
  const ev = d.event || {};
  const name = oneLine(d.name) || 'someone';
  const subject = `[${SITE}] Waitlist entry from ${name}`;
  const rows = [
    ['Received', `${newYorkTime(d.created_at)} (New York time)`],
    ['Kind', 'Waitlist'],
    ['Name', oneLine(d.name) || '(not given)'],
    ['Email', oneLine(d.email) || '(not given)'],
    ['Phone', oneLine(d.phone) || '(not given)'],
    ['Event', `${oneLine(ev.name)}, ${dateShort(ev.event_date)}`],
    ['People', waitingPeople(d)],
    ['News opt-in', d.news_opt_in === true ? 'Yes' : 'No'],
  ];
  const next = 'The event is full. Offer a spot from the event\'s Waitlist in the team portal when one opens.';
  const reply = d.email ? `Press Reply to answer ${name} at ${oneLine(d.email)}.` : '';
  const text = [`Waitlist entry from the ${SITE} site.`, '', ...rows.map(([a, b]) => `${a}: ${b}`), '', next, '',
    ...(reply ? [reply, ''] : [])].join('\n');
  const table = '<table role="presentation" style="border-collapse:collapse;margin:0">' +
    rows.map(([a, b]) => `<tr><th scope="row" style="text-align:left;vertical-align:top;padding:3px 16px 3px 0;font-weight:600;white-space:nowrap">${escapeHtml(a)}</th><td style="padding:3px 0">${escapeHtml(b)}</td></tr>`).join('') +
    '</table>';
  const html = page(subject,
    `<p style="margin:0 0 16px">Waitlist entry from the ${SITE} site.</p>` + table +
    `<p style="margin:28px 0 0">${escapeHtml(next)}</p>` +
    (reply ? `<p style="margin:12px 0 0">${escapeHtml(reply)}</p>` : ''));
  return { subject, text, html };
}

// ---------------------------------------------------------------- step 26: volunteers and replies

// "You are getting this because you offered to volunteer at December Circuit on Saturday, December 19, 2026." The
// footer of a message to an event's volunteers (eventMessage's why).
export function volunteerWhyLine(ev) {
  const name = oneLine(ev?.name) || SITE;
  const day = dateLong(ev?.event_date);
  return `You are getting this because you offered to volunteer at ${name}${day ? ` on ${day}` : ''}.`;
}

// The day a message came in, as the person who sent it reads it: "Wednesday, December 9, 2026" in New York.
function dayOf(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { timeZone: ZONE, dateStyle: 'full' }).format(d);
}

// The team's reply to one message, to the address it came from.
//   r: { subject, body, from (the sender's name), received_at (when the message came in), canReply }
// The body is the plain text as written: escaped in the html part, line breaks kept, and only text that starts with
// https:// becomes a link. It is signed with the sender's name, then says what it answers.
export function replyEmail(r) {
  const subject = oneLine(r.subject);
  const body = String(r.body ?? '').replace(/\r\n?/g, '\n').trim();
  const from = oneLine(r.from);
  const day = dayOf(r.received_at);
  const why = `This answers your message to ${SITE}${day ? ` of ${day}` : ''}.`;
  const foot = r.canReply ? 'To write back, reply to this email.' : '';

  const text = [
    body,
    '',
    ...(from ? [from] : []),
    SITE,
    SITE_URL,
    '',
    '--',
    why,
    ...(foot ? [foot] : []),
    '',
  ].join('\n');

  const html = page(subject,
    `<div style="margin:0;white-space:pre-wrap">${linkify(body)}</div>` +
    `<p style="margin:20px 0 0">${from ? `${escapeHtml(from)}<br>` : ''}${SITE}<br><a href="${SITE_URL}">${SITE_URL.replace('https://', '')}</a></p>` +
    '<hr style="margin:28px 0 12px;border:0;border-top:1px solid currentColor;opacity:.25">' +
    `<p style="margin:0 0 4px;font-size:13px;opacity:.75">${escapeHtml(why)}</p>` +
    (foot ? `<p style="margin:0 0 4px;font-size:13px;opacity:.75">${escapeHtml(foot)}</p>` : ''));

  return { subject, text, html };
}

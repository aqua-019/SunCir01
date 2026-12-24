// The kit page (step 28): every component of public/look.css in its variants, sizes and states, in one colour set, for
// the screenshots (kit-<set>) and axe. The dev server answers /__test/kit?set=<id> and /__test/kit.css only with
// SC_FAKES=1 (scripts/fakes.mjs), so it is never deployed. The page loads what a page of the site loads, in the same
// order (the fonts, look.css, ui.css, the Dusk block, then the set's own file last), under the site's CSP: no inline
// style and no inline script. Its words are made up, as the mockup's are; the site's words come from the site document.

import { readFileSync } from 'node:fs';
import { THEME_LIST, themeOf } from '../lib/site/themes.js';
import { NETWORKS, NETWORK_IDS } from '../public/shared/social.js';
import { SERVICES, SERVICE_IDS } from '../public/shared/podcast.js';

const ROOT = new URL('../', import.meta.url);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const KIT_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The kit page's own stylesheet: Dusk's block, as the pay page has it, and the page's layout. */
export function kitCss() {
  const pay = readFileSync(new URL('public/pay/pay.css', ROOT), 'utf8');
  const dusk = /:root\{color-scheme:var\(--scheme\);[^}]*\}/.exec(pay.replace(/\/\*[\s\S]*?\*\//g, ''));
  if (!dusk) throw new Error('kit: no Dusk block in pay.css');
  return `${dusk[0]}
.kit{width:min(1120px,100% - 2rem);margin:0 auto;padding:28px 0 64px}
.kit h1{font:800 2rem/1 var(--font-d);text-transform:uppercase;margin:0 0 6px}
.kit h2{font:800 1.4rem/1 var(--font-d);text-transform:uppercase;letter-spacing:.02em;margin:34px 0 12px}
.kit-row{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:12px}
.kit-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:12px}
.kit-cell{display:grid;gap:8px;align-content:start}
.kit-cap{font:600 .72rem/1.3 var(--font-d);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3)}
.kit-card{min-height:118px;padding:14px}
.kit-media{height:150px}
.kit-photo{display:grid;gap:12px;align-items:end;min-height:180px;padding:12px;border-radius:var(--r-media);overflow:hidden;position:relative}
.kit-photo>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1}
.kit-photo{isolation:isolate}
.kit-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-top:12px}
.kit-big{font-size:2.1rem;line-height:1;margin-top:10px}
.kit-wide{width:100%}
.kit-sheet{max-width:420px}
.kit-slide{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;max-width:420px;margin-top:12px}
.kit-dock-links{flex:1;display:flex;justify-content:center;gap:16px;font:700 .8125rem/1 var(--font-d);letter-spacing:.1em;color:var(--ink-2)}
.kit-dock-name{font:800 1rem/1 var(--font-d);letter-spacing:.06em}
.kit-dock-name b,.kit-sun-word{color:var(--coral-text)}
.kit-text{color:var(--ink-2)}
.kit-small{font-size:var(--fs-small)}
.kit-alert-t{font:600 1rem/1.3 var(--font-b)}
.kit-alert-l{font-size:.8125rem;color:var(--ink-2);margin:4px 0 0}
.kit .lk-iconlinks{margin-top:56px}
.kit .kit-worded{margin-top:12px}
.kit-tip>.lk-tip{display:block;left:0;transform:none}
.kit-70>i{width:70%}
.kit-40>i{width:40%}
.kit-edge{background:linear-gradient(#33407E 50%,#F8A55E 75%,#16365C 76%)}
.kit .kit-still{position:relative;inset:auto;z-index:auto;width:100%;min-width:0;height:auto;max-height:none;margin:0;animation:none}
.kit dialog.kit-still[open]{animation:none}
.kit-still>.lk-curtain-in{min-height:0;padding:20px;animation:none}
.kit .kit-dark{border-radius:var(--r-panel)}
.kit-gaps{display:grid;gap:12px;margin:12px 0}
.kit-gaps>.kit-row,.kit-gaps>.kit-grid{margin:0}
.kit-gaps>legend,.kit-row>legend{margin-bottom:8px}
.kit .lk-page-sheet{animation:none}
.kit .lk-places{margin-top:14px;width:max-content;max-width:100%}
@media (max-width:999px){
.kit .lk-places{width:100%}
}
.kit-pad{padding:12px 16px}
.kit-glass{border-radius:24px}
.kit .kit-cap-in{position:static}
@media (max-width:640px){
.kit .kit-lines{margin-top:12px}
}
.kit-narrow{max-width:260px;margin-top:12px}
.kit .lk-down{--x:35%;--y:40%}
.kit .lk-hold{--lk-p:.5}
`;
}

function buttons() {
  const ranks = [['lk-sun', 'Register'], ['lk-clear', 'See the board'], ['lk-ledge', 'Take a spot']];
  const sizes = [['lk-32', '32'], ['lk-40', '40'], ['', '44'], ['lk-48', '48']];
  let out = '';
  for (const [rank, word] of ranks) {
    out += `<div class="kit-cell"><span class="kit-cap">${rank.slice(3)}</span><div class="kit-row">`;
    for (const [size, px] of sizes) out += `<button type="button" class="lk-btn ${rank} ${size}">${esc(word)} ${px}</button>`;
    out += `<button type="button" class="lk-btn ${rank}" disabled>Full</button><button type="button" class="lk-btn ${rank}" aria-busy="true">Saving</button></div></div>`;
  }
  return out;
}

// Step 39: every network's icon link, the first with its tooltip held open.
function iconLinks() {
  return NETWORK_IDS.map((id, i) => `<li><a class="lk-icon lk-iconlink${i ? '' : ' kit-tip'}" href="#${id}" aria-label="The group on ${esc(NETWORKS[id].name)}"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="/look/social/icons.svg#${id}"/></svg><span class="lk-tip" aria-hidden="true">The group on ${esc(NETWORKS[id].name)}</span></a></li>`).join('');
}

// Step 41: the icon link with its word beside it, for each place the podcast can be; its glyphs are the site's.
const SHOW_GLYPHS = { apple: 'applepodcasts', buzzsprout: 'headphones' };
function wordedLinks() {
  return SERVICE_IDS.map((id) => `<li><a class="lk-icon lk-iconlink lk-worded" href="#${id}"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="/look/social/icons.svg#${SHOW_GLYPHS[id] || id}"/></svg><span>${esc(SERVICES[id].name)}</span></a></li>`).join('');
}

/** The page for one set; with motion off, <html> carries data-motion="off", as the site's Motion switch draws it. */
export function kitPage(setId, { motion = true } = {}) {
  const set = THEME_LIST.find((t) => t.id === setId) ? themeOf(setId) : themeOf('dusk');
  const link = set.stylesheet ? `\n<link rel="stylesheet" href="${set.stylesheet}">` : '';
  return `<!DOCTYPE html>
<html lang="en"${motion ? '' : ' data-motion="off"'}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="${set.theme_color}">
<title>The kit: ${esc(set.name)}</title>
<link rel="stylesheet" href="/fonts/v1/fonts.css">
<link rel="stylesheet" href="/look.css">
<link rel="stylesheet" href="/admin/kit.css">
<link rel="stylesheet" href="/ui.css">
<link rel="stylesheet" href="/__test/kit.css">${link}
<script defer src="/look.js"></script>
</head>
<body>
<main class="kit" data-set="${set.id}">
<p class="lk-kicker">The kit</p>
<h1 class="lk-display">${esc(set.name)}</h1>
<p class="kit-text">${esc(set.line)}</p>

<h2 class="lk-h2">Buttons</h2>
<div class="kit-grid">${buttons()}</div>
<div class="kit-row"><button type="button" class="lk-icon" aria-label="Menu">≡</button><button type="button" class="lk-icon" aria-label="Close">×</button></div>
<div class="kit-row"><a class="lk-link" href="#k1">Every photo and video</a><a class="lk-link lk-back" href="#k2">Back to Sunset Circuit</a><a class="lk-link lk-up" href="#k3">Back to the start line</a></div>
<ul class="lk-iconlinks kit-worded" role="list">${wordedLinks()}</ul>

<section class="kit-press" aria-labelledby="k-press"><h2 class="lk-h2" id="k-press">Pressed, held, stamped</h2>
<div class="kit-row"><span class="lk-btn lk-sun lk-48 lk-down">Sun</span><span class="lk-btn lk-clear lk-48 lk-down">Glass</span><span class="lk-btn lk-ledge lk-48 lk-down">Ledge</span></div>
<div class="kit-row"><button type="button" class="lk-btn lk-ledge lk-48 lk-hold" data-lk-held data-lk-words="Hold to mark paid">Hold to mark paid</button><span class="lk-stamp">In</span></div>
<div class="kit-row"><label class="kit-row"><input class="lk-switch" type="checkbox" role="switch" checked> On</label><label class="kit-row"><input class="lk-switch" type="checkbox" role="switch"> Off</label></div></section>

<h2 class="lk-h2">Surfaces</h2>
<div class="kit-grid">
<div class="lk-panel kit-card"><p class="lk-label">Panel</p><p class="kit-text">Content stays opaque.</p></div>
<div class="lk-raised kit-card"><p class="lk-label">Raised</p><p class="kit-text">Two-layer contact and drop shadow.</p></div>
<figure class="lk-media kit-media"><img src="/media/s7-ocean.jpg" alt="The ocean at the start line"><figcaption class="lk-caption">400m · 1:06</figcaption></figure>
<div class="lk-well kit-card"><p class="lk-label">Well</p><p class="lk-num kit-big">3:43</p><p class="kit-small">Plank record</p></div>
</div>

<h2 class="lk-h2">Fields</h2>
<div class="kit-two">
<div class="kit-cell"><label class="kit-cap" for="k-f1">Glass</label><input id="k-f1" class="lk-search" type="search" placeholder="Search names or pass codes"></div>
<div class="kit-cell"><label class="kit-cap" for="k-f2">Filled</label><input id="k-f2" class="lk-field" type="text" value="Avery Brooks"></div>
<div class="kit-cell"><label class="kit-cap" for="k-f3">Underline</label><input id="k-f3" class="lk-line" type="email" placeholder="you@example.com"></div>
<div class="kit-cell"><label class="kit-cap" for="k-f4">Select</label><span class="lk-select"><select id="k-f4" class="lk-field"><option>Youth</option><option>Open</option><option>Masters</option></select></span></div>
<div class="kit-cell"><label class="kit-cap" for="k-f5">Text area</label><textarea id="k-f5" class="lk-field">A note for the team.</textarea></div>
<div class="kit-cell"><label class="kit-cap" for="k-f6">Disabled</label><input id="k-f6" class="lk-field" type="text" value="Closed" disabled></div>
</div>
<div class="kit-row">
<label class="kit-row"><input class="lk-check" type="checkbox" checked> I agree</label>
<label class="kit-row"><input class="lk-check" type="checkbox"> Email me</label>
<label class="kit-row"><input class="lk-check" type="checkbox" disabled> Closed</label>
</div>
<fieldset class="kit-row"><legend class="kit-cap">Radio</legend>
<label class="kit-row"><input class="lk-radio" type="radio" name="k-r" checked> Morning</label>
<label class="kit-row"><input class="lk-radio" type="radio" name="k-r"> Evening</label>
<label class="kit-row"><input class="lk-radio" type="radio" name="k-r" disabled> Night</label>
</fieldset>

<h2 class="lk-h2">Badges</h2>
<div class="kit-row">
<span class="lk-word">New</span><span class="lk-word">Live</span>
<span class="lk-status">Open</span><span class="lk-status lk-ok">Checked in</span><span class="lk-status lk-err">Refused</span><span class="lk-status lk-sun">Waiting</span><span class="lk-status lk-quiet">Closed</span>
<span class="lk-count">12 left</span><span class="lk-tag">Youth</span>
</div>

<h2 class="lk-h2">Tabs</h2>
<div class="kit-row">
<div class="lk-seg" role="tablist" aria-label="Challenge"><button type="button" role="tab" aria-selected="false">400m</button><button type="button" role="tab" aria-selected="true">Pushups</button><button type="button" role="tab" aria-selected="false">Squats</button><button type="button" role="tab" aria-selected="false">Plank</button></div>
<div class="lk-seg lk-40" role="tablist" aria-label="Distance, large"><button type="button" role="tab" aria-selected="false">Men</button><button type="button" role="tab" aria-selected="false">Women</button><button type="button" role="tab" aria-selected="true">Youth</button></div>
</div>
<nav class="lk-tabs kit-row" aria-label="Dates"><a href="#dec" aria-current="page">Dec 19</a><a href="#jan">Jan 16</a><a href="#feb">Feb 20</a></nav>
<div class="lk-filters kit-row" aria-label="Filter"><button type="button" aria-pressed="true">All <b>48</b></button><button type="button" aria-pressed="false">New <b>6</b></button><button type="button" aria-pressed="false">Mine <b>3</b></button><button type="button" aria-pressed="false" disabled>Spam <b>0</b></button></div>

<h2 class="lk-h2">Switches, slider, slide to confirm</h2>
<div class="kit-row">
<label class="kit-row"><input class="lk-switch" type="checkbox" role="switch"> Sound</label>
<label class="kit-row"><input class="lk-switch" type="checkbox" role="switch" checked> Motion</label>
<label class="kit-row"><input class="lk-switch" type="checkbox" role="switch" disabled> Closed</label>
</div>
<div class="kit-slide"><label class="sr" for="k-sl">Spots</label><input id="k-sl" class="lk-slider" type="range" min="0" max="120" value="70"><output class="lk-value" for="k-sl">70 spots</output></div>
<div class="lk-confirm kit-sheet" data-lk-done-words="Sent to 212 people"><span class="lk-confirm-fill"></span><button type="button" class="lk-confirm-knob" aria-label="Slide, or press, to send to 212 people">›</button><span class="lk-confirm-label" aria-hidden="true">Slide to send to 212</span><span class="sr" data-lk-say="" aria-live="polite"></span></div>

<h2 class="lk-h2">Bars and meters</h2>
<div class="kit-two">
<div class="kit-cell"><div class="lk-meter-row"><meter class="lk-meter" min="0" max="120" value="96" aria-label="Spots taken">96 of 120</meter><span class="kit-small">96 of 120 taken</span></div>
<div class="lk-meter-row"><progress class="lk-meter lk-tide" max="100" value="40" aria-label="Checked in">40%</progress><span class="kit-small">40% checked in</span></div></div>
<table class="lk-table"><thead><tr><th scope="col">Name</th><th scope="col" class="lk-n">400m</th><th scope="col" class="lk-n">Plank</th></tr></thead>
<tbody><tr><td>Avery Brooks</td><td class="lk-n">1:06</td><td class="lk-n">3:43</td></tr><tr><td>Jordan Lee</td><td class="lk-n">1:11</td><td class="lk-n">2:58</td></tr><tr><td>Sam Rivera</td><td class="lk-n">1:19</td><td class="lk-n">2:30</td></tr></tbody></table>
</div>

<h2 class="lk-h2">Navigation</h2>
<nav class="lk-dock" aria-label="The dock"><span class="kit-dock-name">Sunset <b>Circuit</b></span><span class="kit-dock-links"><a href="#r" aria-current="location">Results</a><a href="#e">Events</a><a href="#b">Book</a></span><button type="button" class="lk-btn lk-sun lk-40">Register</button></nav>
<div class="kit-two">
<nav class="lk-tabbar" aria-label="The bottom bar"><a href="#t" aria-current="page">Today</a><a href="#e2">Events</a><a href="#m">Messages</a><a href="#mo">More</a></nav>
<div class="lk-topbar"><span class="kit-dock-name">Sunset <b>Circuit</b></span><button type="button" class="lk-icon" aria-label="Open the menu">≡</button></div>
</div>

<h2 class="lk-h2">Messages</h2>
<div class="kit-photo"><img src="/media/s7-groupbeach.jpg" alt="">
<div class="kit-two">
<div class="lk-toast" role="status"><span class="lk-toast-i" aria-hidden="true">✓</span><span class="lk-toast-l">Spot taken: Timer · Dec 19</span><button type="button" class="lk-btn lk-clear lk-32">Undo</button></div>
<div class="lk-alert" role="alertdialog" aria-labelledby="k-al-t" aria-describedby="k-al-l"><p class="kit-alert-t" id="k-al-t">Remove this sign-up?</p><p class="kit-alert-l" id="k-al-l">Its 3 places are freed at once.</p><div class="lk-alert-acts"><button type="button" class="lk-btn lk-clear lk-40">Cancel</button><button type="button" class="lk-btn lk-sun lk-40">Remove</button></div></div>
</div>
</div>
<div class="lk-sheet kit-sheet" role="dialog" aria-label="A sheet"><div class="lk-sheet-body"><p class="lk-label">Sheet</p><p class="kit-text">Glass chrome over opaque content.</p></div></div>

<h2 class="lk-h2">Icon links and the tooltip</h2>
<ul class="lk-iconlinks" role="list">${iconLinks()}</ul>
<h2 class="lk-h2">Search</h2>
<div class="kit-two">
<div class="kit-cell"><label class="kit-cap" for="k-q1">With its icon</label><span class="lk-find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5"/></svg><input id="k-q1" class="lk-search" type="search" placeholder="Find any text"></span></div>
<div class="kit-cell"><label class="kit-cap" for="k-q2">With a clear button</label><span class="lk-find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5"/></svg><input id="k-q2" class="lk-search" type="search" value="Avery"><button type="button" class="lk-find-x" aria-label="Clear the search">✕</button></span></div>
</div>

<h2 class="lk-h2">Status chips</h2>
<div class="kit-row">
<span class="lk-status lk-gold">Owes $25</span><span class="lk-status lk-tide">Draft</span><span class="lk-status lk-ok"><span class="lk-sign" aria-hidden="true">✓</span>Paid</span><span class="lk-status lk-err"><span class="lk-sign" aria-hidden="true">!</span>Full: uploads stop</span><span class="lk-status lk-quiet lk-24">Closed 24</span><span class="lk-tag lk-22">Owner 22</span>
</div>
<div class="kit-narrow"><span class="lk-status lk-gold lk-wraps">Not saved: 2 things need fixing first, then save again</span></div>

<h2 class="lk-h2">Segmented rows</h2>
<div class="kit-cell kit-narrow"><nav class="lk-seg lk-wrap" aria-label="Challenges, wrapped"><a href="#s0">400m</a><a href="#s1" aria-current="page">Pushups</a><a href="#s2">Squats</a><a href="#s3">Plank</a><a href="#s4">Total</a></nav></div>
<div class="kit-cell kit-narrow"><nav tabindex="0" class="lk-seg lk-scroll" aria-label="Challenges, scrolling"><a href="#s0">400m</a><a href="#s1" aria-current="page">Pushups</a><a href="#s2">Squats</a><a href="#s3">Plank</a><a href="#s4">Total</a></nav></div>
<div class="kit-cell kit-narrow"><nav class="lk-seg lk-fill" aria-label="Two halves"><a href="#s0" aria-current="page">Men</a><a href="#s1">Women</a></nav></div>
<div class="kit-cell kit-narrow"><nav class="lk-seg lk-long" aria-label="Long answers"><a href="#s0" aria-current="page">A team of four</a><a href="#s1">Just me</a><a href="#s2">We are not sure yet</a></nav></div>
<div class="kit-cell kit-narrow"><div class="lk-fade"><nav class="lk-seg lk-40" aria-label="An event's parts"><a href="#s0">Sign-ups</a><a href="#s1">Email</a><a href="#s2" aria-current="page">Results</a><a href="#s3">Photos</a><a href="#s4">Details</a></nav></div></div>

<h2 class="lk-h2">Filters and a table of lines</h2>
<div class="kit-gaps"><nav class="lk-filters" aria-label="Filter by links"><a href="#f1" aria-current="page">All <b>48</b></a><a href="#f2">New <b>6</b></a><a href="#f3">Mine <b>3</b></a></nav>
<div class="lk-filters lk-scroll" role="group" aria-label="Compare"><span class="lk-on">Dec 19</span><button type="button" aria-pressed="false">Nov 21</button><button type="button" aria-pressed="false">Oct 17</button></div>
<fieldset class="kit-row"><legend class="kit-cap">Filter by radios</legend><span class="lk-filters"><label><input class="sr" type="radio" name="k-fr" checked>Everyone <b>48</b></label><label><input class="sr" type="radio" name="k-fr">Paid <b>40</b></label></span></fieldset>
</div>
<table class="lk-table lk-lines kit-lines"><caption class="lk-off-phone">Going and paid, by event</caption><thead><tr><th scope="col">Event</th><th scope="col" class="lk-n">Going</th><th scope="col" class="lk-n">Paid</th></tr></thead><tbody><tr><th scope="row">Dec 19</th><td class="lk-n" data-w="going">48</td><td class="lk-n" data-w="paid">40</td></tr><tr><th scope="row">Jan 16</th><td class="lk-n" data-w="going">31</td><td class="lk-n" data-w="paid">28</td></tr></tbody></table>

<h2 class="lk-h2">Stats in wells</h2>
<div class="kit-grid"><div class="lk-well lk-stat"><b>48</b><span>Going</span></div><div class="lk-well lk-stat"><b>12</b><span>Spots left</span></div><div class="lk-well lk-stat lk-owes"><b>$75</b><span>Owes</span></div><div><span class="lk-well lk-figure">24</span></div></div>

<h2 class="lk-h2">The sky, a job and who is in</h2>
<div class="kit-two"><div class="lk-sky"><svg viewBox="0 0 360 232" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="kit-sky" x2="0" y2="1"><stop offset=".5" stop-color="#33407E"/><stop offset=".8" stop-color="#B8607C"/><stop offset="1" stop-color="#F8A55E"/></linearGradient></defs><rect width="360" height="176" fill="url(#kit-sky)"/><path class="lk-sky-arc" d="M14 176Q172 -7 324 176"/><circle class="lk-sky-sun" cx="318" cy="166" r="19"/><rect y="176" width="360" height="56" fill="#16365C"/><line class="lk-sky-mark" x1="324" x2="324" y1="170" y2="184"/><text x="324" y="201" text-anchor="middle">Sunset</text></svg><div class="lk-sky-w"><p class="lk-sky-t">5:40 PM</p><h2>January Circuit</h2></div></div>
<div class="kit-cell"><a class="lk-btn lk-sun lk-job" href="#k4"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 4h5v16h-5M4 12h10M10.5 8.5 14 12l-3.5 3.5"/></svg><span><b>Check people in</b><small>19 still to come</small></span></a><span class="lk-dots" aria-hidden="true">${'<i class="lk-on"></i>'.repeat(7)}${'<i></i>'.repeat(5)}</span><div class="lk-media kit-media"><img src="/media/s7-ocean.jpg" alt="The ocean, today's sky at its edge"><i class="lk-sky-edge kit-edge" aria-hidden="true"></i></div></div></div>

<h2 class="lk-h2" id="k-along">Things in time, and an empty place</h2>
<div class="kit-two"><div class="lk-along"><ul class="lk-along-r is-past"><li><a class="lk-row" href="#k-along"><span class="lk-date lk-small"><span>Oct</span><span>14</span></span><b>October</b><span class="lk-tag lk-24">Past</span></a></li></ul><h3 class="lk-label lk-along-now">Today, Tue, Nov 24</h3><div class="lk-raised kit-card"><b>December</b><p class="kit-text">In 25 days</p></div><ul class="lk-along-r is-later"><li><a class="lk-row" href="#k-along"><span class="lk-date lk-small"><span>Jan</span><span>16</span></span><b>January</b><span class="lk-status lk-24">Open</span></a></li></ul><ul class="lk-along-r is-drafts"><li><a class="lk-row" href="#k-along"><span class="lk-date lk-small"><span>Feb</span><span>20</span></span><b>February</b><span class="lk-tag lk-24">Draft</span></a></li></ul></div>
<div class="kit-cell"><div class="lk-empty lk-dash"><p>No sign-ups yet. Each one shows here with its people and its pass.</p><p><a class="lk-link" href="#k-along">Check its Details</a></p></div></div></div>

<h2 class="lk-h2">Errors</h2>
<div class="kit-two"><div class="kit-cell"><label class="kit-cap" for="k-er">Email</label><input id="k-er" class="lk-field" type="text" value="avery@" aria-invalid="true" aria-describedby="k-er-e"><p class="lk-error" id="k-er-e"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>Check the email address.</p></div>
<div class="kit-cell"><p class="lk-form-error">That email and password do not match.</p><p class="lk-form-error lk-wait">Too many tries. Wait 10 minutes.</p></div></div>

<h2 class="lk-h2">Choices</h2>
<fieldset class="kit-gaps"><legend class="kit-cap">A raised card each</legend><div class="kit-grid"><label class="lk-raised lk-choice kit-card"><input class="lk-radio" type="radio" name="k-c" checked><span>Dusk</span></label><label class="lk-raised lk-choice kit-card"><input class="lk-radio" type="radio" name="k-c"><span>Sunrise</span></label></div></fieldset>
<fieldset class="kit-gaps"><legend class="kit-cap">A photo each</legend><div class="lk-picks"><label class="lk-pick"><input type="radio" name="k-p" checked><span class="lk-media"><img src="/media/s7-ocean.jpg" alt=""></span><span class="lk-pick-ck" aria-hidden="true">✓</span><span>The ocean</span></label><label class="lk-pick"><input type="radio" name="k-p"><span class="lk-well">None</span><span>No photo</span></label></div></fieldset>

<h2 class="lk-h2">Glass in glass</h2>
<div class="kit-photo"><img src="/media/s7-groupbeach.jpg" alt=""><div class="kit-two"><div class="lk-glass kit-card kit-glass"><p class="lk-label">A glass card</p><p class="kit-text">The next event, on the sky.</p><button type="button" class="lk-btn lk-clear">See the board</button></div><div><span class="lk-caption lk-flat kit-cap-in">Heat 2, no blur</span></div></div></div>

<h2 class="lk-h2">Rows</h2>
<div class="kit-two"><ul class="lk-rows"><li><a class="lk-row lk-go" href="#r1">Photos and video</a></li><li><button type="button" class="lk-row lk-go">Email entrants</button></li></ul>
<div class="kit-cell"><button type="button" class="lk-row lk-alone lk-go">Dec 19, 48 going</button><details class="lk-fold" open><summary>Past events (4)</summary><p class="kit-text kit-pad">Folded away until asked for.</p></details><p class="lk-said">No events yet.</p></div></div>

<h2 class="lk-h2">Windows and bars</h2>
<div class="kit-two"><dialog class="lk-window kit-still" open aria-labelledby="k-w1"><header class="lk-window-h"><div><p class="lk-kicker">Round 4</p><h2 id="k-w1">Sign up</h2></div><button type="button" class="lk-icon" aria-label="Close the window">×</button></header><div class="lk-window-b"><p class="kit-text">The opaque body of a window.</p></div><footer class="lk-window-f"><button type="button" class="lk-btn lk-clear">Back</button><button type="button" class="lk-btn lk-ledge">Next</button></footer></dialog>
<dialog class="lk-window lk-solid kit-still" open aria-labelledby="k-w2"><div class="lk-head kit-pad"><p class="lk-label" id="k-w2">An opaque window</p></div><p class="kit-text kit-pad">Its header alone is glass.</p></dialog>
<div class="lk-viewer kit-pad kit-dark"><button type="button" class="lk-icon" aria-label="Close the viewer">×</button> <span class="lk-viewer-l">Photo 2 of 8</span></div>
<dialog class="lk-curtain kit-still" open aria-label="The phone menu"><div class="lk-curtain-in"><nav aria-label="Menu links"><a href="#m1">Results</a><a href="#m2">Events</a></nav></div></dialog>
<div class="lk-menu kit-still"><button type="button" class="lk-btn lk-clear">See the live site</button><button type="button" class="lk-btn lk-clear">Versions</button></div>
<div class="lk-page-sheet"><p class="lk-label">A sheet in its page</p></div></div>
<nav class="lk-tabbar lk-places kit-still" aria-label="Places"><div class="lk-places-in"><a href="#p1" aria-current="page"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg><span>Today</span></a><a href="#p2"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v13H4zM4 10h16"/></svg><span>Events</span></a><a href="#p3"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M5 7h14M5 17h14"/></svg><span>More</span></a></div></nav>

<h2 class="lk-h2">Podium, bars and the rail</h2>
<div class="kit-two"><ol class="lk-podium" aria-label="The first three"><li><b>Avery</b><span>398</span><span class="lk-step">1</span></li><li><b>Jordan</b><span>371</span><span class="lk-step lk-raised">2</span></li><li><b>Sam</b><span>355</span><span class="lk-step lk-raised">3</span></li></ol>
<div class="kit-cell"><span class="lk-bar kit-70" aria-hidden="true"><i></i></span><span class="lk-bar lk-tide kit-40" aria-hidden="true"><i></i></span><meter class="lk-meter lk-gold" min="0" max="100" value="86" aria-label="Storage, nearly full">86%</meter><meter class="lk-meter lk-err" min="0" max="100" value="100" aria-label="Storage, full">100%</meter><ol class="lk-rail"><li class="done"><b>✓</b><span>You</span></li><li class="now"><b>2</b><span>Challenges</span></li><li><b>3</b><span>Waiver</span></li><li><b>4</b><span>Pay</span></li></ol><p class="lk-rail-n">Step 2 of 4</p></div></div>

<h2 class="lk-h2">Dates, counts, steps and notes</h2>
<div class="kit-two"><div class="kit-cell"><div class="kit-row"><div class="lk-date"><span>Dec</span><b>19</b></div><div class="lk-date lk-small"><span>Jan</span><b>16</b></div><span class="lk-tally lk-coral">3</span><span class="lk-tally lk-gold">2</span><span class="lk-tally">12</span><span class="lk-tally lk-ok">✓</span><span class="lk-count lk-20">4</span></div>
<ol class="lk-well lk-timeline"><li><time>5:00</time><b>Check-in opens</b><span>At the tent</span></li><li class="lk-now"><time>6:12</time><b>Sunset</b><span>The start</span></li></ol></div>
<div class="kit-cell"><ol class="lk-steps"><li>Open the event.</li><li>Press Check in.</li></ol><ol class="lk-steps lk-bare"><li>Come 15 minutes early.</li><li>Show your pass.</li></ol><p class="lk-note">This event is hidden.</p><p class="lk-note lk-err">Two results are missing.</p><p class="lk-note lk-tide"><span class="lk-note-i" aria-hidden="true">!</span> Jordan is editing too.</p><p class="lk-tip-line">The change shows in a minute.</p></div></div>

<h2 class="lk-h2">The small ones</h2>
<div class="kit-two"><div class="kit-cell"><label class="kit-cap" for="k-pw">Password</label><div class="lk-reveal"><input id="k-pw" class="lk-field" type="password" value="sunset"><button type="button" class="lk-btn lk-clear lk-40 lk-reveal-b" aria-pressed="false">Show</button></div><div class="lk-dash kit-pad kit-text">No flyer yet.</div></div>
<div class="lk-raised lk-card"><div class="lk-media kit-media"><img src="/media/s7-ocean.jpg" alt="The ocean, first on the strip"><span class="lk-tag lk-card-n" aria-hidden="true">1</span></div><p class="kit-text kit-pad">The ocean at the start line</p></div></div>

</main>
</body>
</html>
`;
}

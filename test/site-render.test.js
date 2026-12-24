// lib/site/render.js: the pages drawn from the site document. The default document must draw 0.2's three pages
// (kept in test/fixtures/v0.2/) with only the changes listed here.
import { noEvening } from './fixtures/no-evening.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, siteData, templateTags } from '../lib/site/render.js';
import { loadTemplates, readTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { browserWords, browserLists, WORDS, LIBRARY } from '../lib/site/spec.js';

const T = loadTemplates();
const fixture = (page) => readFileSync(new URL(`./fixtures/v0.2/${page}.html`, import.meta.url), 'utf8');
// Whitespace between tags does not count.
const norm = (s) => s.replace(/>\s+</g, '><').trim();
// What the renderer adds to every page: the words block, the shared modules (step 19, and step 38's photos.js, and step 46's sunset.js: the
// pay page has rich.js, and from step 50 sunset.js for its receipt) and
// site.js, before the page's first script.
const DATA_BLOCK = /<script type="application\/json" id="sc-site">[^<]*<\/script>\n<script type="module" src="\/?shared\/rich\.js"><\/script>\n(<script type="module" src="\/?shared\/rules\.js"><\/script>\n<script type="module" src="\/?shared\/photos\.js"><\/script>\n)?<script type="module" src="\/?shared\/sunset\.js"><\/script>\n<script defer src="\/?site\.js"><\/script>\n/;

// Step 12: every page names the version drawn, 0 for the default document, right before its description.
const VERSION_LINE = /<meta name="sc-version" content="0">\n/;

// Step 13: every page's head says how it looks when shared, from words it already had: og:type, og:site_name,
// og:title, og:description (when there is one), og:image (with a share picture) and twitter:card.
const SHARE_LINES = /(<meta property="og:(type|site_name|title|description|image)" content="[^"]*">\n|<meta name="twitter:card" content="summary(_large_image)?">\n)/g;

// Every way the drawn home page differs from 0.2's, each [0.2's text, the new text]. Nothing else may differ.
const HOME_CHANGES = [
  // The design catalogue's records are in the document's lists (catalogue), so records.js is gone.
  ['<script src="records.js"></script>\n', ''],
  // The offers are drawn by ui.js from the document's offers list, with "from $" from the document's words.
  [" document.getElementById('offers').innerHTML=SC.offers.map(function(o){return '<li><b>'+o.name+'</b><span>'+o.line+'</span><em class=\"num\">from $'+o.base.toLocaleString('en-US')+'</em></li>'}).join('');\n", ''],
  // The water starts only when the hero is on the page (a document can hide the hero).
  [" var sea=SCShore.mount(", " if(hero){var sea=SCShore.mount("],
  [" if(!sea.ok)meter.hidden=true;else paint=SCShore.meter(sea,meter);\n", " if(!sea.ok)meter.hidden=true;else paint=SCShore.meter(sea,meter);}\n"],
];

// Step 14: the page's colours are tokens (custom properties), so a theme can reach them. Each pair is 0.2's text and the
// token that replaced it, whose Start Line value is the same colour; boxes take the theme's roundness (--r and --r-btn,
// 0 in Start Line) and text links its underline (--link-deco, none in Start Line). The screenshots hold the pixels.
const STEP14_TOKENS = [
  [" --focus:#9EC5FF;--err:#FFB4A8;--bar:rgba(243,113,73,.42);--tag-bg:#FFC61A;--tag-ink:#151C28;\n --font-d:\"Barlow Condensed\",\"Arial Narrow\",\"Roboto Condensed\",Impact,sans-serif;--font-b:\"Barlow\",\"Segoe UI\",system-ui,sans-serif;\n --r:0;--r-btn:0;--ease:cubic-bezier(0,0,.2,1);--dur-sheet:.36s}",
   " --focus:#9EC5FF;--err:#FFB4A8;--bar:rgba(243,113,73,.42);--tag-bg:#FFC61A;--tag-ink:#151C28;\n --ink-hi:#FFFFFF;--paper:#FFFFFF;--on-paper:#151C28;--on-paper-2:#525F7A;--cream:#FCFAF8;\n --sky-1:#081C45;--sky-2:#13406C;--sky-3:#8A5A66;--sky-4:#F37149;--sky-5:#FB9851;--sea-1:#0C2552;--sea-2:#081C45;\n --sun-1:#FFF3C4;--sun-2:#FFC61A;--sun-3:#FB9851;--sun-glow:rgba(255,198,26,.35);\n --water-deep:#081C45;--water-sea:#13406C;--water-coral:#F37149;--water-gold:#FFC61A;--water-foam:#FFFFFF;--water-sand:#CFC6B8;--water-wet:#A0ADB7;\n --top-bg:rgba(14,18,27,.94);--dock-bg:rgba(14,18,27,.96);--band-card:rgba(14,18,27,.55);--meter-bg:rgba(8,28,69,.82);--meter-line:rgba(255,255,255,.55);\n --shade:rgba(8,28,69,.4);--scrim:rgba(8,28,69,.6);--photo-fade:rgba(8,28,69,.88);--toast-bg:#151C28;--toast-line:rgba(255,255,255,.16);\n --font-d:\"Barlow Condensed\",\"Arial Narrow\",\"Roboto Condensed\",Impact,sans-serif;--font-b:\"Barlow\",\"Segoe UI\",system-ui,sans-serif;\n --text-size:100%;--r:0;--r-btn:0;--focus-w:3px;--link-deco:none;--ease:cubic-bezier(0,0,.2,1);--dur-sheet:.36s}"],
  ["option{color:#151C28}", "option{color:var(--on-paper)}"],
  [".top.stuck{background:rgba(14,18,27,.94);", ".top.stuck{background:var(--top-bg);"],
  ["letter-spacing:.06em;text-transform:uppercase;text-decoration:none;min-height:44px}", "letter-spacing:.06em;text-transform:uppercase;text-decoration:var(--link-deco);min-height:44px}"],
  ["letter-spacing:.08em;text-transform:uppercase;text-decoration:none;border-bottom:2px solid transparent;", "letter-spacing:.08em;text-transform:uppercase;text-decoration:var(--link-deco);border-bottom:2px solid transparent;"],
  ["background:linear-gradient(180deg,#081C45 0%,#13406C 30%,#8a5a66 46%,#F37149 53.6%,#FB9851 55.7%,#0c2552 56%,#081C45 100%)}", "background:linear-gradient(180deg,var(--sky-1) 0%,var(--sky-2) 30%,var(--sky-3) 46%,var(--sky-4) 53.6%,var(--sky-5) 55.7%,var(--sea-1) 56%,var(--sea-2) 100%)}"],
  ["background:radial-gradient(circle,#FFF3C4 0 30%,#FFC61A 62%,#FB9851 100%);box-shadow:0 0 90px 30px rgba(255,198,26,.35);", "background:radial-gradient(circle,var(--sun-1) 0 30%,var(--sun-2) 62%,var(--sun-3) 100%);box-shadow:0 0 90px 30px var(--sun-glow);"],
  ["background:linear-gradient(180deg,#0c2552,#081C45);z-index:-2}", "background:linear-gradient(180deg,var(--sea-1),var(--sea-2));z-index:-2}"],
  ["font-weight:800;line-height:.84;color:#fff}", "font-weight:800;line-height:.84;color:var(--ink-hi)}"],
  ["padding:.3rem .35rem .3rem .9rem;background:rgba(8,28,69,.82);color:#fff;", "padding:.3rem .35rem .3rem .9rem;border-radius:var(--r);background:var(--meter-bg);color:var(--ink-hi);"],
  ["padding:0 .9rem;border:1.5px solid rgba(255,255,255,.55);background:transparent;color:#fff;", "padding:0 .9rem;border-radius:var(--r-btn);border:1.5px solid var(--meter-line);background:transparent;color:var(--ink-hi);"],
  ["font-weight:800;line-height:.9;color:#fff}", "font-weight:800;line-height:.9;color:var(--ink-hi)}"],
  [".band{background:linear-gradient(180deg,#13406C,#081C45)}", ".band{background:linear-gradient(180deg,var(--sea),var(--deep))}"],
  ["padding:.6rem 1rem;min-width:104px;background:var(--surface);", "padding:.6rem 1rem;min-width:104px;border-radius:var(--r);background:var(--surface);"],
  ["background:var(--gold);color:#151C28;border-color:var(--gold)}", "background:var(--gold);color:var(--on-navy);border-color:var(--gold)}"],
  [".band .role{background:rgba(14,18,27,.55)}", ".band .role{background:var(--band-card)}"],
  [".side{padding:1.4rem;border:1px solid var(--line);", ".side{padding:1.4rem;border-radius:var(--r);border:1px solid var(--line);"],
  [".player{display:grid;gap:1.1rem;align-content:start;padding:1.4rem;", ".player{display:grid;gap:1.1rem;align-content:start;padding:1.4rem;border-radius:var(--r);"],
  [".slot{padding:1rem;border:1.5px dashed", ".slot{padding:1rem;border-radius:var(--r);border:1.5px dashed"],
  [".card{padding:clamp(1.1rem,2.5vw,1.8rem);", ".card{padding:clamp(1.1rem,2.5vw,1.8rem);border-radius:var(--r);"],
  ["min-height:40px;color:var(--ink);text-decoration:none;font-weight:600;", "min-height:40px;color:var(--ink);text-decoration:var(--link-deco);font-weight:600;"],
  ["background:rgba(14,18,27,.96);border-top:2px solid var(--gold)}", "background:var(--dock-bg);border-top:2px solid var(--gold)}"],
];

// Step 16: below 360 px the footer's columns are a token (--foot-narrow), two as before in Start Line, one in High
// contrast, whose larger type did not fit two at 320 px. Nothing changes from 360 px up.
const STEP16 = [
  ['--focus-w:3px;--link-deco:none;--ease', '--focus-w:3px;--link-deco:none;--foot-narrow:1fr 1fr;--ease'],
  ['@media(max-width:760px){.foot-g{grid-template-columns:1fr 1fr}}\n', '@media(max-width:760px){.foot-g{grid-template-columns:1fr 1fr}}\n@media(max-width:359px){.foot-g{grid-template-columns:var(--foot-narrow)}}\n'],
];

// Step 21: the top's heading at 3:1 or more on the sky, and the facts board a dl of dt and dd pairs only. Start Line's
// sky holds --sky-hold (#A5605E) from 48% to 52.5%, behind the heading's last line, and only then turns coral; the
// Register button sits after the dl, which lays its pairs on the board's own columns (subgrid), so every box stays
// where it was. The screenshots hold the pixels: the sky changes between 46% and 53.6% of the top, the board not at all.
const STEP21 = [
  ['--sky-3:#8A5A66;--sky-4:#F37149;', '--sky-3:#8A5A66;--sky-hold:#A5605E;--sky-hold-from:48%;--sky-hold-to:52.5%;--sky-4:#F37149;'],
  ['/* hero: sky above a horizon at 56 percent, sea below */',
    '/* hero: sky above a horizon at 56 percent, sea below. The sky holds --sky-hold from --sky-hold-from to --sky-hold-to,\n'
    + '   behind the heading\'s last line, and only then turns coral (step 21: the heading at 3:1 or more on the sky). */'],
  ['var(--sky-3) 46%,var(--sky-4) 53.6%', 'var(--sky-3) 46%,var(--sky-hold) var(--sky-hold-from),var(--sky-hold) var(--sky-hold-to),var(--sky-4) 53.6%'],
  ['align-items:center;padding-block:1.1rem}\n.board dt{', 'align-items:center;padding-block:1.1rem}\n'
    + '/* The facts are a dl of dt and dd pairs; the Register button sits after it (step 21). The dl lays its pairs on the\n'
    + '   board\'s own columns (subgrid), so every box is where it was when the button was the dl\'s last child. */\n'
    + '.board dl{grid-column:1/6;align-self:stretch;display:grid;grid-template-columns:auto auto 1fr auto auto;grid-template-columns:subgrid;align-items:center;row-gap:1rem}\n.board dt{'],
  ['@media(max-width:1180px){.board .wrap{grid-template-columns:1fr 1fr 1fr}.board div:last-child{display:none}',
    '@media(max-width:1180px){.board .wrap,.board dl{grid-template-columns:1fr 1fr 1fr}.board dl{grid-column:1/-1;grid-template-columns:subgrid}.board .b-go{display:none}'],
  ['@media(max-width:900px){.board .wrap{grid-template-columns:1fr 1fr}', '@media(max-width:900px){.board .wrap,.board dl{grid-template-columns:1fr 1fr}.board dl{grid-template-columns:subgrid}'],
  ['<dl class="wrap">', '<div class="wrap"><dl>'],
  ['<div data-sc-feat><button class="btn" data-sc-open="reg" data-ev="dec19">Register now</button></div>\n  </dl>',
    '</dl>\n<div class="b-go" data-sc-feat><button class="btn" data-sc-open="reg" data-ev="dec19">Register now</button></div>\n</div>'],
];

// Step 28 (schema 6): the default document is Dusk, whose theme-color is its ground (#0F1423), on all three pages. On
// the home page the hero card's button says the header's Register (its own Register now is gone), and the four new
// words are drawn hidden, each after a comment naming the step that draws its control: the phone menu's two in the
// header (step 29), See the board on the card (step 29) and Back to the start line in the footer (step 30).
// The kit is linked on all three: look.css after the fonts and before ui.css, look.js deferred before the page's own
// first script that needs it (ui.js, or pay.js on the pay page).
const STEP28_ALL = [
  ['<meta name="theme-color" content="#0E121B">', '<meta name="theme-color" content="#0F1423">'],
  [/<link rel="stylesheet" href="(\/?)ui\.css">/, '<link rel="stylesheet" href="$1look.css">\n<link rel="stylesheet" href="$1ui.css">'],
  [/<script defer src="(\/?)(ui|pay\/pay)\.js"><\/script>/, '<script defer src="$1look.js"></script>\n<script defer src="$1$2.js"></script>'],
];
// Step 45: the drift is behind the gallery and the pay page too, so both load the water's script, after everything the page
// itself needs.
const STEP45 = [[/<script defer src="(\/gallery\/gallery|\/pay\/pay)\.js"><\/script>/, '<script defer src="$1.js"></script><script defer src="/shore.js"></script>']];
const STEP28_HOME = [
  ['data-ev="dec19">Register now</button></div>',
    'data-ev="dec19">Register</button><!-- Step 28: the card\'s See the board words, kept hidden until step 29 draws its glass button. --><span hidden>See the board</span></div>'],
  ['data-per="VLAW-154">Register</button>\n </div>\n</header>',
    'data-per="VLAW-154">Register</button>\n  <!-- Step 28: the phone menu button\'s words, kept hidden (not drawn, not focusable, not read) until step 29 draws the button. -->\n'
    + '  <span hidden>Menu</span><span hidden>Close the menu</span>\n </div>\n</header>'],
  [/(  <small>Sunset Circuit began [^<]*<\/small>\n)( <\/div>\n<\/footer>)/,
    '$1  <!-- Step 28: the link back to the top\'s words, kept hidden until step 30 draws the link. -->\n  <span hidden>Back to the start line</span>\n$2'],
];
// Step 46: the home page's theme-color is the evening's first stop. A section's space is its own (--sec-t is the part above
// its words, where the ground changes), and the page's two ends are the first and the last stop.
// The title and the description no longer speak of the build.
const STEP46_HOME = [['<meta name="theme-color" content="#0F1423">', '<meta name="theme-color" content="#3F213C">'],
  ['<title>Sunset Circuit Start Line</title>', '<title>Sunset Circuit · Fitness on the sand at Jacksonville Beach</title>'],
  ['content="Sunset Circuit: the Start Line build, in review. Nothing is charged yet."', 'content="A monthly fitness challenge on the sand at Jacksonville Beach, for kids and adults: four challenges, one sunset."']];
const STEP46_STYLE = [
  [(rules) => rules.find((r) => r.startsWith('.sec{')), ['body{--ground:var(--eve-0);background:var(--eve-0)}', 'body[data-sc-past]{background:var(--eve-6)}',
    '.sec{--sec-t:clamp(2.75rem,7vw,6rem);padding:var(--sec-t) 0 clamp(1.75rem,6vw,5rem)}',
    // less space between the parts on a phone
    '@media(max-width:720px){.sec{--sec-t:2.5rem;padding-bottom:14px}}', '@media(max-width:720px){.sec-h{margin-bottom:var(--s-4)}}', '@media(max-width:720px){.lede{margin-top:10px}}']],
];

// Step 17: the fonts come from the site, on all three pages. The same faces, so the same pixels.
const STEP17 = [
  ['<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
    + '<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700&display=swap" rel="stylesheet">',
  '<link rel="preload" href="/fonts/v1/barlow-condensed-800-latin.woff2" as="font" type="font/woff2" crossorigin>\n'
    + '<link rel="preload" href="/fonts/v1/barlow-400-latin.woff2" as="font" type="font/woff2" crossorigin>\n'
    + '<link rel="stylesheet" href="/fonts/v1/fonts.css">'],
];

// Step 19: every page script is deferred, after the shared modules the words block brings (public/shared/rules.js
// takes rules.js's place), and the home page's inline start is public/home.js, deferred last.
const STEP19 = {
  home: [
    ['<script src="data.js"></script>', '<script defer src="data.js"></script>'],
    ['<script src="shore.js"></script>', '<script defer src="shore.js"></script>'],
    ['<script src="api.js"></script>', '<script defer src="api.js"></script>'],
    ['<script src="rules.js"></script>\n', ''],
    ['<script src="ui.js"></script>', '<script defer src="ui.js"></script>\n<script defer src="home.js"></script>'],
    [/<script>\n\(function\(\)\{\n SCUI\.init\(\);\n[\s\S]*?\n\}\)\(\);\n<\/script>\n/, ''],
  ],
  gallery: [
    ['<script src="/data.js"></script>', '<script defer src="/data.js"></script>'],
    ['<script src="/api.js"></script>', '<script defer src="/api.js"></script>'],
    ['<script src="/rules.js"></script>\n', ''],
    ['<script src="/ui.js"></script>', '<script defer src="/ui.js"></script>'],
    ['<script src="/gallery/gallery.js"></script>', '<script defer src="/gallery/gallery.js"></script>'],
  ],
  pay: [
    ['<script src="/api.js"></script>', '<script defer src="/api.js"></script>'],
    ['<script src="/pay/pay.js"></script>', '<script defer src="/pay/pay.js"></script>'],
  ],
};

// From step 28 the home page's style element is laid out by part (docs/look.md, "Parts and their owners"): its rules
// are compared as a set (each rule with its @media, comments and order aside), and the rest of the page as before.
// A rule that step 28 or later changes is listed in a STYLE list of its own: how to find 0.2's rule, and the new rule.
function styleRules(css) {
  const out = []; let i = 0;
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const block = (from) => { let d = 0; for (let k = from; k < css.length; k++) { if (css[k] === '{') d++; else if (css[k] === '}') { d--; if (!d) return k; } } return css.length; };
  const tidy = (r) => r.replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').trim();
  while (i < css.length) {
    const open = css.indexOf('{', i); if (open < 0) break;
    const head = css.slice(i, open).trim(); const end = block(open);
    if (/^@media/.test(head)) for (const r of styleRules(css.slice(open + 1, end))) out.push(tidy(head) + '{' + r + '}');
    else out.push(tidy(head + '{' + css.slice(open + 1, end) + '}'));
    i = end + 1;
  }
  return out;
}
const STYLE = /<style>\n?([\s\S]*?)<\/style>/;
// Step 28: Dusk's tokens in place of Start Line's (the block public/pay/pay.css holds too, test/site-themes.test.js),
// and in 13 rules a colour's role or a curve: the gold words are highlight text (--hl), big numbers --num, the lanes'
// numbers sun as text, the bands the alternate ground, and the header's transitions the colour spring.
const STEP28_STYLE = [
  ['.band', 'background:linear-gradient(180deg,var(--sea),var(--deep))', 'background:var(--bg-alt)'],
  ['.board .big', 'color:var(--gold)', 'color:var(--num)'],
  ['.eyebrow', 'color:var(--gold)', 'color:var(--hl)'],
  ['.foot a:hover,.foot button:hover', 'color:var(--gold)', 'color:var(--hl)'],
  ['.hero h1 span', 'color:var(--gold)', 'color:var(--hl)'],
  ['.intro p.big b', 'color:var(--gold)', 'color:var(--hl)'],
  ['.lane .n', 'color:var(--coral)', 'color:var(--coral-text)'],
  ['.offers em', 'color:var(--gold)', 'color:var(--hl)'],
  ['.player-row', 'color:var(--gold)', 'color:var(--hl)'],
  ['.side dd', 'color:var(--gold)', 'color:var(--hl)'],
  ['.top nav a:hover', 'border-color:var(--gold)', 'border-color:var(--hl)'],
  ['.top nav a', 'transition:border-color .2s var(--ease)', 'transition:border-color var(--spring-fx-t) var(--spring-fx)'],
  ['.top', 'transition:background-color .2s var(--ease)', 'transition:background-color var(--spring-fx-t) var(--spring-fx)'],
];
const DUSK_RULE = styleRules(readFileSync(new URL('../public/pay/pay.css', import.meta.url), 'utf8')).find((r) => r.startsWith(':root{'));
const STYLE_CHANGES = [
  [(rules) => rules.find((r) => r.startsWith(':root{')), DUSK_RULE],
  // Step 44, one scale of sizes and spacing: 24 px is the kit's 23.
  [(rules) => rules.find((r) => r.startsWith('h4.sub{')), 'h4.sub{font-size:var(--fs-part);margin:2rem 0 .8rem}'],
  ...STEP28_STYLE.map(([head, from, to]) => [(rules) => rules.find((r) => r.startsWith(head + '{') && r.includes(from)), (r) => r.replace(from, to)]),
];
// Step 29 (0.6, the home page's top half): the header, the phone menu, the hero, the intro, Records to beat, the lanes,
// the board and the bar with Register are redrawn from docs/design/0.6/, so they are no longer 0.2's: their own tests
// (test/a11y.test.js, test/site-look.test.js, test/home.test.js), the journeys and the screenshots hold them. They are
// cut out of both pages here, and the rules of their style blocks out of both styles: on the drawn page by the blocks
// docs/look.md gives step 29, on 0.2's by the rules those blocks held at step 28 (STEP29_HEADS, each a rule's head).
const STEP29_CUT = [/<header class="top">[\s\S]*?<\/header>\n?/, /<section class="hero"[\s\S]*?<\/section>/, /<section class="sec intro">[\s\S]*?<\/section>/,
  /<section (?:class="sec recs" )?aria-label="Records to beat">[\s\S]*?<\/section>/, /<section class="sec[^"]*" id="lanes">[\s\S]*?<\/section>/,
  /<section class="sec band[^"]*" id="board">[\s\S]*?<\/section>/, /<div class="dock[^"]*"[^>]*>[\s\S]*?<\/button><\/div>/];
const STEP29_HEADS = [
  '.top',
  '.top.stuck',
  '.top .wrap',
  '.logo',
  '.logo img',
  '.top nav',
  '.top nav a',
  '.top nav a:hover',
  '@media(max-width:940px){.top nav',
  '@media(max-width:940px){.top .btn',
  '.hero',
  '.sun',
  '.sea-mask',
  '.hero canvas',
  '.hero-in',
  '.hero h1',
  '.hero h1 span',
  '.board',
  '.board .wrap',
  '.board dl',
  '.board dt',
  '.board dd',
  '.board .big',
  '.shore-meta',
  '.shore-meta small',
  '.shore-meta button',
  '@media(max-width:1180px){.board .wrap,.board dl',
  '@media(max-width:1180px){.board dl',
  '@media(max-width:1180px){.board .b-go',
  '@media(max-width:1180px){.board dd',
  '@media(max-width:900px){.board .wrap,.board dl',
  '@media(max-width:900px){.board dl',
  '@media(max-width:900px){.board .b-where',
  '@media(max-width:900px){.hero',
  '@media(max-width:900px){.shore-meta',
  '.intro .wrap',
  '.intro p.big',
  '.intro p.big b',
  '@media(max-width:860px){.intro .wrap',
  '.marks',
  '.rec',
  '.rec span',
  '.rec b',
  '.rec small',
  '.rec small b',
  '@media(max-width:820px){.marks',
  '.strip',
  '@media(min-width:701px){.strip .ph',
  '.lanes',
  '.lane',
  '.lane .n',
  '.lane h3',
  '.lane p',
  '@media(max-width:860px){.lane',
  '@media(max-width:860px){.lane .n',
  '@media(max-width:860px){.lane p,.lane .btn',
  '.band',
  '.page-h',
  '.podium',
  '.pd',
  '.pd-r',
  '.pd.p1',
  '.pd.p2',
  '.pd.p3',
  '@media(max-width:520px){.pd',
  '@media(max-width:520px){.podium',
  '.band .res-card,.band .ev,.band .role',
  '.dock',
  '.dock b',
  '.dock small',
  '@media(max-width:900px){.dock',
];
const STEP29_BLOCKS = /\/\* ── part: ([\w-]+) \(step 29\) ── \*\/[\s\S]*?\/\* ── end: \1 ── \*\//g;
const cut29 = (html) => STEP29_CUT.reduce((h, re) => h.replace(re, ''), html);
// Step 30 (0.6, the home page's bottom half): Events, the reel, Book the Circuit, Crew, the FAQ and the footer are
// redrawn from docs/design/0.6/ in the same way, and cut out of both pages here, with the rules of the blocks
// docs/look.md gives step 30 (STEP30_HEADS: the rules those blocks held at step 29).
const STEP30_CUT = [/<section class="sec[^"]*"(?: style="[^"]*")? id="(?:events|reel|book|crew|faq)"[^>]*>[\s\S]*?<\/section>/g, /<footer class="foot">[\s\S]*?<\/footer>/];
const STEP30_HEADS = [
  'figure.shot', 'figure.shot img', 'figure.shot figcaption', '.cols', '@media(max-width:900px){.cols',
  '.side', '.side h3', '.side p', '.side .btn', '.side dl', '.side dt', '.side dd',
  '.watch-g', '.player', '.player h3', '.player p', '.player-row', '.player .fld', '.slot', '.slot b', '@media(max-width:860px){.watch-g',
  '.card', '.card>.q>.fld:first-child', '.offers', '.offers li', '.offers b', '.offers span', '.offers em',
  '@media(max-width:560px){.offers li', '@media(max-width:560px){.offers span', '.case', '.case h3', '.case p',
  'footer.foot', '.foot-g', '.foot h3', '.foot a,.foot button', '.foot a:hover,.foot button:hover', '.foot small',
  '@media(max-width:760px){.foot-g', '@media(max-width:359px){.foot-g', '@media(min-width:901px){footer.foot',
];
const STEP30_BLOCKS = /\/\* ── part: ([\w-]+) \(step 30\) ── \*\/[\s\S]*?\/\* ── end: \1 ── \*\//g;
// Step 41: 0.2 had no Podcast section.
const cut41 = (html) => html.replace(/<section class="sec" id="podcast">[\s\S]*?<\/section>/, '');
const cut30 = (html) => STEP30_CUT.reduce((h, re) => h.replace(re, ''), html);
// Step 31 (0.6, the windows, the gallery and the pay page): the home page's signup block (docs/look.md) is cut out
// with the rule it held at step 30 (STEP31_HEADS); the windows themselves are drawn by ui.js and styled in ui.css.
const STEP31_HEADS = ['.dlg-h h2,.done h2'];
// Step 43: the rules of 0.2's page that nothing draws any more.
const STEP43_HEADS = ['.eyebrow', '.btn', '.btn.sm'];
// The gallery's and the pay page's header and main are redrawn in the 0.6 look (their own files): cut from both.
const STEP31_CUT = [/<header class="(?:gal|pay)-bar">[\s\S]*?<\/header>/, /<main id="main"[\s\S]*?<\/main>/];
const cut31 = (html) => STEP31_CUT.reduce((h, re) => h.replace(re, ''), html);
const STEP31_BLOCKS = /\/\* ── part: ([\w-]+) \(step 31\) ── \*\/[\s\S]*?\/\* ── end: \1 ── \*\//g;

function apart(html) {
  const m = STYLE.exec(html);
  if (!m) return { page: html, rules: [] };
  return { page: html.replace(STYLE, '<style></style>'), rules: styleRules(m[1]).sort() };
}

function expected(page) {
  let s = fixture(page);
  const changes = (page === 'home' ? HOME_CHANGES.concat(STEP14_TOKENS, STEP16, STEP21, STEP28_HOME) : []).concat(STEP17, STEP19[page], STEP28_ALL, page === 'home' ? STEP46_HOME : STEP45);
  for (const [from, to] of changes) {
    const count = from instanceof RegExp ? (s.match(new RegExp(from.source, 'g')) || []).length : s.split(from).length - 1;
    assert.equal(count, 1, 'a listed change is not in 0.2 exactly once: ' + String(from).slice(0, 60));
    s = s.replace(from, to);
  }
  return s;
}

for (const page of ['home', 'gallery', 'pay']) {
  test(`the default document draws 0.2's ${page} page`, () => {
    // The templates as written (step 43): the comments that mark each part's block say which rules a step redrew.
    const html = render(defaultDocument(), page, { templates: readTemplates() });
    assert.match(html, DATA_BLOCK);
    assert.equal(html.split('name="sc-version"').length, 2, 'the version line, once');
    assert.match(html, VERSION_LINE);
    assert.match(html, /<meta property="og:type" content="website">\n<meta property="og:site_name" content="Sunset Circuit">\n<meta property="og:title" content="[^"]+">\n/);
    assert.ok(html.includes('<meta name="twitter:card" content="summary">\n'));
    let drawn = noEvening(html).replace(DATA_BLOCK, '').replace(VERSION_LINE, '').replace(SHARE_LINES, '');
    if (page !== 'home') drawn = cut31(drawn);
    if (page === 'home') drawn = cut30(cut29(cut41(drawn).replace(STYLE, (m) => m.replace(STEP29_BLOCKS, '').replace(STEP30_BLOCKS, '').replace(STEP31_BLOCKS, ''))));
    const got = apart(drawn);
    const want = apart(expected(page));
    for (const [find, to] of page === 'home' ? STYLE_CHANGES.concat(STEP46_STYLE) : []) {
      const from = find(want.rules);
      const k = want.rules.indexOf(from);
      assert.ok(k >= 0, 'a listed rule is in the style: ' + String(find).slice(0, 80));
      want.rules.splice(k, 1, ...[].concat(typeof to === 'function' ? to(from) : to));
    }
    if (page !== 'home') want.page = cut31(want.page);
    if (page === 'home') {
      want.page = cut30(cut29(want.page));
      want.rules = want.rules.filter((r) => !STEP29_HEADS.concat(STEP30_HEADS, STEP31_HEADS, STEP43_HEADS).some((h) => r.startsWith(h + '{')));
    }
    assert.equal(norm(got.page), norm(want.page));
    assert.deepEqual(got.rules, want.rules.sort(), 'the style holds the same rules');
  });
}

test('the words block sits right before the first page script, with site.js', () => {
  const home = render(defaultDocument(), 'home', { templates: T });
  assert.match(home, /<script type="module" src="shared\/rich\.js"><\/script>\n<script type="module" src="shared\/rules\.js"><\/script>\n<script type="module" src="shared\/photos\.js"><\/script>\n<script type="module" src="shared\/sunset\.js"><\/script>\n<script defer src="site\.js"><\/script>\n<script defer src="data\.js"><\/script>/);
  const gallery = render(defaultDocument(), 'gallery', { templates: T });
  assert.match(gallery, /<script type="module" src="\/shared\/rich\.js"><\/script>\n<script type="module" src="\/shared\/rules\.js"><\/script>\n<script type="module" src="\/shared\/photos\.js"><\/script>\n<script type="module" src="\/shared\/sunset\.js"><\/script>\n<script defer src="\/site\.js"><\/script>\n<script defer src="\/data\.js"><\/script>/);
  const pay = render(defaultDocument(), 'pay', { templates: T });
  assert.match(pay, /<script type="module" src="\/shared\/rich\.js"><\/script>\n<script type="module" src="\/shared\/sunset\.js"><\/script>\n<script defer src="\/site\.js"><\/script>\n<script defer src="\/api\.js"><\/script>/);
  for (const html of [home, gallery, pay]) assert.equal(html.split('id="sc-site"').length, 2);
});

test('the words block holds only the words the page\'s scripts use, and the lists on the home page only', () => {
  const doc = defaultDocument();
  for (const page of ['home', 'gallery', 'pay']) {
    const html = render(doc, page, { templates: T });
    const json = /<script type="application\/json" id="sc-site">([^<]*)<\/script>/.exec(html)[1];
    const data = JSON.parse(json);
    assert.deepEqual(Object.keys(data.words).sort(), browserWords(page).sort(), page);
    assert.deepEqual(Object.keys(data.lists).sort(), browserLists(page).sort(), page);
    for (const k of Object.keys(data.words)) assert.equal(data.words[k], doc.words[k]);
  }
  assert.ok(browserWords('gallery').length < 20);
  assert.equal(browserLists('pay').length, 0);
});

test('no word can close the words block: < is written \\u003c and reads back as typed', () => {
  const doc = defaultDocument();
  doc.words['gallery.loading'] = '</script><script>alert(1)</script>';
  doc.words['gallery.rest'] = 'a b';
  const html = render(doc, 'gallery', { templates: T });
  const json = /<script type="application\/json" id="sc-site">([^<]*)<\/script>/.exec(html)[1];
  assert.ok(!json.includes('<'));
  assert.equal(JSON.parse(json).words['gallery.loading'], '</script><script>alert(1)</script>');
  assert.equal(JSON.parse(json).words['gallery.rest'], 'a b');
  assert.equal(siteData(doc, 'gallery'), json);
});

test('each word is escaped for where it lands: text, attributes and rich text', () => {
  const doc = defaultDocument();
  doc.words['hero.kicker'] = '<b>Bold</b> & "quoted"';
  doc.words['events.side.photo.alt'] = '"onmouseover=alert(1) x="';
  doc.words['intro.big'] = '**Kept** <script>alert(1)</script> [link](#faq)';
  doc.words['site.name'] = '<i>SC</i>';
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.includes('<p class="lk-kicker hero-k">&lt;b&gt;Bold&lt;/b&gt; &amp; "quoted"</p>'));
  assert.ok(html.includes('alt="&quot;onmouseover=alert(1) x=&quot;"'));
  assert.ok(html.includes('<b>Kept</b> &lt;script&gt;alert(1)&lt;/script&gt; <a class="lnk in" href="#faq">link</a>'));
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(html.includes('&lt;i&gt;SC&lt;/i&gt;</span></a>'));
});

test('the head: title, description, robots on the home page only, and the share image when there is one', () => {
  const doc = defaultDocument();
  doc.meta.pages.home.title = 'A & B';
  doc.meta.pages.home.description = 'Say "hi"';
  let html = render(doc, 'home', { templates: T, shareImage: 'https://abc.public.blob.vercel-storage.com/media/site/x.jpg' });
  assert.ok(html.includes('<title>A &amp; B</title>'));
  assert.ok(html.includes('<meta name="description" content="Say &quot;hi&quot;">'));
  assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'));
  assert.ok(html.includes('<meta property="og:image" content="https://abc.public.blob.vercel-storage.com/media/site/x.jpg">'));
  doc.meta.robots = '';
  doc.meta.pages.home.description = '';
  html = render(doc, 'home', { templates: T, shareImage: 'javascript:alert(1)' });
  assert.ok(!html.includes('name="robots"'));
  assert.ok(!html.includes('name="description"'));
  assert.ok(!html.includes('og:image'));
  // the gallery never had a robots line; the pay page keeps its own, whatever the document says
  assert.ok(!render(doc, 'gallery', { templates: T }).includes('name="robots"'));
  assert.ok(render(doc, 'pay', { templates: T }).includes('<meta name="robots" content="noindex, nofollow">'));
});

test('sections follow the document: its order, hidden ones left out', () => {
  const doc = defaultDocument();
  doc.sections = [doc.sections[0], doc.sections[10], ...doc.sections.slice(1, 10)];
  doc.sections.find((s) => s.type === 'reel').show = 'none';
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.indexOf('id="faq"') < html.indexOf('class="sec intro'));
  assert.ok(html.indexOf('class="hero"') < html.indexOf('id="faq"'));
  assert.ok(!html.includes('id="reel"'));
  assert.ok(html.includes('id="board"'));
});

test('nav and footer links: a link for a target, a button for a window, unsafe targets never drawn', () => {
  const doc = defaultDocument();
  doc.nav.links = [{ id: 'a', label: 'Photos', target: '/gallery' }, { id: 'b', label: 'Ask', target: 'window:contact' }, { id: 'c', label: 'X', target: 'javascript:alert(1)' }];
  doc.nav.register = 'Sign up';
  doc.footer.columns = [{ id: 'x', title: 'Mine', links: [{ id: 'p', label: 'Pod <cast>', target: 'https://sunset-circuit.com/podcast' }] }];
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.includes('<nav aria-label="Sections"><a href="/gallery">Photos</a><button type="button" data-sc-open="contact">Ask</button><a href="#">X</a></nav>'));
  assert.ok(html.includes('data-sc-feat>Sign up</button>'));
  assert.ok(html.includes('<div><h3>Mine</h3><a href="https://sunset-circuit.com/podcast">Pod &lt;cast&gt;</a></div>'));
  assert.ok(!html.includes('<h3>More</h3>'));
});

test('words with placeholders show the starting values 0.2 showed before its script ran', () => {
  const doc = defaultDocument();
  doc.lists.prize.amount = 2500;
  doc.lists.circuit.minutes = 90;
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.includes('The prize is a flat <span data-sc-bind="prize">$2,500</span>.'));
  assert.ok(html.includes('<dd class="num lk-num" data-sc-bind="prize">$2,500</dd>'));
  assert.ok(html.includes('Every booking is one 90-minute Circuit.'));
});

test('an unknown page is refused; every template tag names a word in the spec or a slot the renderer fills', () => {
  assert.throws(() => render(defaultDocument(), 'admin', { templates: T }), /page_unknown/);
  const all = [T.home, T.gallery, T.pay, T.header, T.footer, ...Object.values(T.sections)];
  const slots = new Set(['robots', 'description', 'share', 'site_data', 'bitcoin_styles', 'bitcoin', 'nav', 'header', 'footer_columns', 'footer', 'sections', 'banner', 'styles', 'theme',
    'photo', 'photos', 'video', 'button', 'sponsors', 'numbers', 'crew_srcset', 'events_side_srcset', 'social', 'show_links', 'podcast_wait']);
  const values = new Set(['title', 'register', 'prize', 'id', 'theme_color', 'foot_eve']);
  for (const [type, tpl] of Object.entries(T.sections)) {
    if (!LIBRARY[type]) continue;
    // a library template's own words are its type's fields, and its root carries the section's id
    assert.match(tpl, /^<section class="[^"]*\blib\b[^"]*" id="\{\{v id\}\}">/, type);
    for (const { kind, name } of templateTags(tpl)) {
      if (kind !== 'x' && kind !== 'v') assert.ok(LIBRARY[type].fields[name.slice(2)] && name.startsWith('c.'), type + ' ' + name);
      if (kind === 'r') assert.equal(LIBRARY[type].fields[name.slice(2)].kind, 'rich', type + ' ' + name);
    }
  }
  for (const tpl of all) {
    for (const { kind, name } of templateTags(tpl)) {
      if (kind === 'x') assert.ok(slots.has(name), name);
      else if (kind === 'v') assert.ok(values.has(name), name);
      else if (name.startsWith('c.')) continue;
      else {
        assert.ok(WORDS[name], 'template word not in the spec: ' + name);
        if (kind === 'r') assert.equal(WORDS[name].kind, 'rich', name);
        if (kind === 'a') assert.notEqual(WORDS[name].kind, 'rich', name);
      }
    }
    // no stray braces left: every {{ is a tag
    assert.equal(tpl.split('{{').length - 1, templateTags(tpl).length);
  }
});

test('the templates are outside public/, so they are never served as files', () => {
  assert.ok(!new URL('../site/templates/', import.meta.url).pathname.includes('/public/'));
});

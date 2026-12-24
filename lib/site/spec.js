// The site document's spec: everything a document may hold, as data. The validator (schema.js), the renderer
// (render.js), the portal routes and the tests all read it. Pure; it imports only themes.js, the colour sets' names
// and swatches, and public/shared/'s social.js, the networks a social link may go to, podcast.js, the places the show may be
// listened on, and rules.js, the sponsors' tiers.
//
// A document is:
//   schema    12 (step 46; lib/site/upgrade.js brings a schema 1 to 11 document up)
//   theme     { id, motion, water, sound }: one of the four colour sets (THEMES) and the three switches (SWITCHES)
//   meta      each page's title and description, the share image (a media id or null) and the robots line
//   nav       the header links, the Register button's words and the announcement banner (BANNER below)
//   sections  the home page's sections in order: [{ id, type, show, layout, content }]. The eleven fixed types
//             (0.2's ten and the podcast) appear once each, with their type as their id and no content; up to 20 library sections (LIBRARY below)
//             carry their own words and photos in content
//   words     every word a visitor can read, as a flat key -> text map (WORDS below)
//   lists     the FAQ, offers, extras, roles, the prize and the other content the page lists (LISTS below)
//   footer    the footer's columns and links
//
// Every field below has a label in plain English, a kind and its limits:
//   text    one line of plain text                 rich    text with **bold**, ==gold==, [links](#board), line breaks
//   label   plain text that goes in an attribute (alt, aria-label, placeholder)
//   url     a link: https://..., a #section on the page, or one of the site's own paths
//   number  a whole number                         flag    true or false
//   choice  one of a fixed list                    id      a short id: letters, digits and dashes
//   target  a url, or window:<name> for one of the windows a footer link opens
//   media   the id of a photo (or, with need: 'video', a video) in the Media tab, or null
//   media_list  a list of photo ids, each once, at most max
//   date    a day as YYYY-MM-DD (New York), or null
//   month   a month as YYYY-MM, or null
//   social  a link to one of the networks in public/shared/social.js: https on the host of the network its item names
//   podcast a link to the show in one of the places in public/shared/podcast.js: https on the host its item names
// max is in characters. empty: the text may be empty. vars: the placeholders the text may use, as {name}; the page
// fills them in. lines: line breaks allowed (rich only). count: space-separated names, exactly that many.
// Where a word shows: at is 'home/<section>', 'home/forms', 'home/header' and the like, 'window/<window>' (a window on
// the home page), 'gallery', 'pay' or 'site' (more than one page). browser: the pages whose browser code reads the
// word from the #sc-site data block (BUNDLES); the others are drawn on the server only.

import { THEME_LIST } from './themes.js';
import { NETWORKS, NETWORK_IDS, SOCIAL_MAX } from '../../public/shared/social.js';
import { SERVICES, SERVICE_IDS, SHOW_MAX } from '../../public/shared/podcast.js';
import { TIERS, SPONSORS_MAX } from '../../public/shared/rules.js';

export const SCHEMA = 14;

// ---------------------------------------------------------------- schema 3: the look (step 14), schema 6 (step 28)
// theme.id is one of the four colour sets (lib/site/themes.js: each one's name, line, swatches and stylesheet): from
// schema 6 `dusk`, `graphite`, `sunrise` and `high-contrast`, in place of step 14's four themes. Dusk is the default
// and has no stylesheet. The three switches are all on by default.
export const THEMES = THEME_LIST.map((t) => t.id);
export const SWITCHES = [
  { id: 'motion', label: 'Motion', line: 'Off: nothing moves or fades in, for everyone.' },
  { id: 'water', label: 'Particle water', line: 'Off: the top shows a still painted sunset, and no particles are behind the pages. Lighter on phones.' },
  { id: 'sound', label: 'Sound', line: 'Off: the sound player is not shown, and no sound can start.' },
];
export const THEME_KEYS = ['id', ...SWITCHES.map((w) => w.id)];
export const THEME_DEFAULT = Object.freeze({ id: 'dusk', motion: true, water: true, sound: true });
export const PAGES = ['home', 'gallery', 'pay'];
// What a page's browser code may be sent: each page's own words, and 'bitcoin' (step 51), which the pay page gets beside
// its own while paying in bitcoin is on, and for the sample invoice.
export const BUNDLES = [...PAGES, 'bitcoin'];

// ---------------------------------------------------------------- schema 4: the forms' questions (step 15)
// forms holds the questions each public form asks after its own fields: sign-up, the booking request, the volunteer
// form and Message the team. The claim window takes none. Every question is { id, label, help, type, required } and,
// by type, options (choice, choices), min and max (number), from and to (date); a sign-up question also says ask
// (once per sign-up, or for each person), people (for each person: everyone, adults or youth) and events (empty for
// every event, or the slugs it is asked on). The core sign-up fields (names, adult or youth, email, phone, the waiver,
// the guardian box, photo permission, the privacy note) are not questions and cannot be changed here, and no answer
// ever changes a price.
export const FORMS = ['signup', 'booking', 'volunteer', 'contact'];
export const FORM_NAMES = { signup: 'Sign-up', booking: 'Booking request', volunteer: 'Volunteer', contact: 'Message the team' };
export const QUESTION_TYPES = ['short', 'long', 'choice', 'choices', 'tick', 'number', 'date'];
export const QUESTION_TYPE_INFO = {
  short: { label: 'Short answer', line: 'One line of text, up to 120 characters.' },
  long: { label: 'Long answer', line: 'A few lines of text, up to 1,000 characters.' },
  choice: { label: 'One choice', line: 'Pick one option: buttons for up to 6, a list for more.' },
  choices: { label: 'Several choices', line: 'Tick any of the options.' },
  tick: { label: 'Tick box', line: 'One box, with the question beside it.' },
  number: { label: 'Number', line: 'A whole number, with a least and a most if you like.' },
  date: { label: 'Date', line: 'A day, with an earliest and a latest if you like.' },
};
export const QUESTIONS_MAX = 10;
export const QUESTION_ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
export const EVENT_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
export const QUESTION_LIMITS = Object.freeze({
  label: 120, help: 200, option: 60, options_min: 2, options_max: 20, radios_max: 6,
  number_min: -1000000, number_max: 1000000, events_max: 20, short: 120, long: 1000,
});
export const ASK = ['signup', 'person'];
export const ASK_LABELS = { signup: 'Once per sign-up', person: 'For each person' };
export const PEOPLE = ['everyone', 'adults', 'youth'];
export const PEOPLE_LABELS = { everyone: 'Everyone', adults: 'Adults only', youth: 'Youth only' };
// Answers, as saved with a sign-up, a person or a message: at most 32 KB of JSON (octet_length(answers::text)).
export const ANSWERS_MAX_BYTES = 32 * 1024;
export const FORMS_DEFAULT = Object.freeze({
  signup: { questions: [] }, booking: { questions: [] }, volunteer: { questions: [] }, contact: { questions: [] },
});
export const MAX_DOC_BYTES = 256 * 1024;

// The home page's fixed sections: 0.2's ten in their order, and the podcast after the board (step 41). Each type appears
// once; the document can hide one.
export const SECTION_TYPES = ['hero', 'intro', 'records', 'lanes', 'board', 'podcast', 'events', 'reel', 'book', 'crew', 'faq'];
export const SECTION_LABELS = {
  hero: 'The top: the big line, the water and the board with the next date',
  intro: 'The line under the top',
  records: 'Records to beat and the photo strip',
  lanes: 'Pick your lane: the three lanes',
  board: 'The board: results, podium and photos of the last event',
  podcast: 'The podcast: where to listen, and the latest winners\' episodes',
  events: 'Next starts: the events, the running order and the box beside them',
  reel: 'The reel and the sound player',
  book: 'Book the Circuit: offers and the quote form',
  crew: 'Volunteer: the crew sheet',
  faq: 'The FAQ',
};

// ---------------------------------------------------------------- schema 2: arranging the home page (step 13)
// show: where a section is drawn. Phones are screens up to 900 pixels wide (where the bar with Register shows at
// the bottom), computers wider. Hiding by device is CSS (display: none); 'none' is not drawn at all.
export const SHOW = ['all', 'phone', 'computer', 'none'];
export const SHOW_LABELS = { all: 'Everywhere', phone: 'Phones only', computer: 'Computers only', none: 'Hidden' };
export const SHOW_NOTE = 'Phones are screens up to 900 pixels wide, where the bar with Register shows at the bottom; computers are wider.';

// Each type's layouts, by id, short name (the Editor's changes list: "now Grid") and name. The first is the default; for the eleven fixed sections it is their own and adds no
// class and no markup. Any other is the class l-<id> on the section's root, and CSS only (public/sections.css).
export const LAYOUTS = {
  hero: [{ id: 'left', short: 'Left', label: 'Text on the left' }, { id: 'centred', short: 'Centred', label: 'Text centred' }],
  intro: [{ id: 'split', short: 'Two columns', label: 'Two columns (as 0.2)' }, { id: 'centred', short: 'Centred', label: 'Centred, one column' }],
  records: [{ id: 'strip', short: 'Strip', label: 'Photos in a strip' }, { id: 'grid', short: 'Grid', label: 'Photos in a grid, two by two' },
    { id: 'carousel', short: 'Carousel', label: 'Photos in a carousel (swipe on phones, arrows on computers)' }],
  lanes: [{ id: 'stacked', short: 'Stacked', label: 'One under another' }, { id: 'across', short: 'Three across', label: 'Three across' }],
  board: [{ id: 'standard', short: 'Standard', label: 'Standard' }],
  podcast: [{ id: 'standard', short: 'Standard', label: 'Standard' }],
  events: [{ id: 'right', short: 'Right', label: 'Box on the right' }, { id: 'left', short: 'Left', label: 'Box on the left' }],
  reel: [{ id: 'beside', short: 'Beside', label: 'Video beside the player' }, { id: 'above', short: 'Above', label: 'Video above the player' }],
  book: [{ id: 'right', short: 'Right', label: 'Quote form on the right' }, { id: 'left', short: 'Left', label: 'Quote form on the left' }],
  crew: [{ id: 'right', short: 'Right', label: 'Crew sheet on the right' }, { id: 'left', short: 'Left', label: 'Crew sheet on the left' }],
  faq: [{ id: 'two', short: 'Two columns', label: 'Groups in two columns (computers)' }, { id: 'one', short: 'One column', label: 'One column' }],
  text: [{ id: 'narrow', short: 'Narrow', label: 'Narrow column' }, { id: 'centred', short: 'Centred', label: 'Centred' }],
  text_image: [{ id: 'right', short: 'Photo right', label: 'Photo on the right' }, { id: 'left', short: 'Photo left', label: 'Photo on the left' }],
  photos: [{ id: 'three', short: '3 across', label: '3 across' }, { id: 'two', short: '2 across', label: '2 across' }, { id: 'four', short: '4 across', label: '4 across' }],
  video: [{ id: 'wide', short: 'Wide', label: 'Wide' }, { id: 'beside', short: 'Beside', label: 'Beside the words' }],
  cta: [{ id: 'band', short: 'Gold band', label: 'Gold band' }, { id: 'quiet', short: 'Quiet', label: 'Quiet' }],
  sponsors: [{ id: 'row', short: 'Row', label: 'In a row' }, { id: 'grid', short: 'Grid', label: 'In a grid' }],
  quote: [{ id: 'large', short: 'Large', label: 'Large' }, { id: 'photo', short: 'With photo', label: 'With photo' }],
  numbers: [{ id: 'row', short: 'Row', label: 'In a row' }, { id: 'two', short: 'Two by two', label: 'Two by two' }],
};

// The library: sections the team can add, any number of each up to LIBRARY_MAX in all. Each has a name, one line
// about it, its fields (built into the Editor like any other field) and the content a new one starts with. A section
// that has nothing to show (photos with none ready and shown, a video section without its video) is not drawn.
export const LIBRARY_MAX = 20;
export const SECTIONS_MAX = SECTION_TYPES.length + LIBRARY_MAX;
const KICKER = { kind: 'text', label: 'The small line above the heading', max: 40, empty: true };
const HEADING = { kind: 'text', label: 'The heading', max: 80 };
export const LIBRARY = {
  text: { label: 'Text', description: 'A heading and a few paragraphs.', fields: {
    kicker: KICKER, heading: HEADING,
    body: { kind: 'rich', label: 'The text', max: 1500, lines: true } },
  starter: { kicker: '', heading: 'A new heading', body: 'Write the text here.' } },
  text_image: { label: 'Text and image', description: 'Words beside a photo.', fields: {
    kicker: KICKER, heading: HEADING,
    body: { kind: 'rich', label: 'The text', max: 1200, lines: true },
    photo: { kind: 'media', label: 'The photo', need: 'photo' },
    caption: { kind: 'text', label: 'The line under the photo', max: 80, empty: true } },
  starter: { kicker: '', heading: 'A new heading', body: 'Write the text here.', photo: null, caption: '' } },
  photos: { label: 'Photos', description: 'Two to twelve photos in a grid; a tap opens the viewer.', fields: {
    kicker: KICKER,
    heading: { kind: 'text', label: 'The heading', max: 80, empty: true },
    photos: { kind: 'media_list', label: 'The photos, in order (2 to 12)', min: 2, max: 12, need: 'photo' },
    captions: { kind: 'flag', label: 'Show each photo\'s caption under it' } },
  starter: { kicker: '', heading: 'Photos', photos: [], captions: false } },
  video: { label: 'Video', description: 'One video, with a few words beside it.', fields: {
    kicker: KICKER, heading: HEADING,
    video: { kind: 'media', label: 'The video', need: 'video' },
    words: { kind: 'rich', label: 'The words beside it', max: 400, empty: true, lines: true } },
  starter: { kicker: '', heading: 'Watch', video: null, words: '' } },
  cta: { label: 'Call to action', description: 'A heading and one button: sign up, book, or a link.', fields: {
    heading: HEADING,
    words: { kind: 'rich', label: 'The words under the heading', max: 300, empty: true },
    button: { kind: 'text', label: 'The button\'s words', max: 30 },
    target: { kind: 'target', label: 'Where the button goes', signup: true } },
  starter: { heading: 'Race the next sunset', words: '', button: 'Register', target: 'window:signup' } },
  // Step 39 (schema 8): the sponsors are one list for the site (LISTS.sponsors); a section says which of them it shows.
  sponsors: { label: 'Sponsors', description: 'The names and logos of those who help, by tier.', fields: {
    kicker: KICKER, heading: HEADING,
    which: { kind: 'choice', label: 'Who it shows', choices: ['current', 'all'],
      labels: { current: 'Current: those with no months, and those whose months include today', all: 'All: everyone in the Sponsors list' } } },
  starter: { kicker: '', heading: 'Thanks to', which: 'current' } },
  quote: { label: 'Quote', description: 'Someone\'s words, with who said them.', fields: {
    quote: { kind: 'text', label: 'The quote', max: 300 },
    who: { kind: 'text', label: 'Who said it', max: 60 },
    role: { kind: 'text', label: 'What they do', max: 60, empty: true },
    photo: { kind: 'media', label: 'Their photo', need: 'photo' } },
  starter: { quote: 'Write the quote here.', who: 'Their name', role: '', photo: null } },
  numbers: { label: 'Numbers', description: 'Two to six big numbers and what they count.', fields: {
    kicker: KICKER,
    heading: { kind: 'text', label: 'The heading', max: 80, empty: true },
    numbers: { kind: 'list', label: 'The numbers', min: 2, max: 6, item: {
      id: { kind: 'id', label: 'Id', max: 40 },
      value: { kind: 'text', label: 'The number', max: 12 },
      label: { kind: 'text', label: 'What it counts', max: 60 } } } },
  starter: { kicker: '', heading: '', numbers: [{ id: 'first', value: '100', label: 'What it counts' }, { id: 'second', value: '12', label: 'What it counts' }] } },
};
export const LIBRARY_TYPES = Object.keys(LIBRARY);
// A library section's id: made when it is added (text-1, photos-2), never changed, and never one of these. They are
// the ids the page's templates and scripts use (test/site-reserved.test.js reads every id="..." in site/templates/ and
// fails when one is missing here), the fixed types and the site's paths.
export const LIBRARY_ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
export const RESERVED_IDS = [
  'top', 'main', 'sea', 'meter', 'marks', 'lanes', 'board', 'events', 'reel', 'vol', 'book', 'offers', 'crew', 'faq',
  'hero', 'intro', 'records', 'sc-site', 'sc-reg', 'sc-contact', 'sc-light', 'sc-photo', 'sc-priv',
  'sc-wait', 'gallery', 'pay', 'admin', 'api', 'media', 'sc-menu', 'podcast', 'pcast-on', 'pcast-eps',
];

// The announcement banner (nav.banner): a thin line above the header on the home page and the gallery. It lives under
// nav because it is part of the header, and because the step 11 audit count (countChanges and 0010's
// site_changed_keys) already counts nav as one key, so no migration is needed. Its days are New York days, inclusive.
export const BANNER_TONES = { gold: 'Gold', coral: 'Coral', night: 'Night' };
export const BANNER = {
  on: { kind: 'flag', label: 'Show the banner' },
  words: { kind: 'rich', label: 'The words', max: 120, empty: true, marks: ['b', 'a'] },
  tone: { kind: 'choice', label: 'Its colour', choices: Object.keys(BANNER_TONES) },
  starts: { kind: 'date', label: 'Starts on (optional)' },
  ends: { kind: 'date', label: 'Ends after (optional)' },
};
export const BANNER_DEFAULT = { on: false, words: '', tone: 'gold', starts: null, ends: null };

// Each fixed section's short name, for the Editor's arrangement and the changes list ("Moved: The FAQ").
export const SECTION_NAMES = {
  hero: 'The top', intro: 'The line under the top', records: 'Records to beat', lanes: 'Pick your lane',
  board: 'The board', podcast: 'The podcast', events: 'Next starts', reel: 'The reel', book: 'Book the Circuit', crew: 'Volunteer', faq: 'The FAQ',
};

// Link targets. A #section must be one of the home page's anchors; a site path one of these.
export const SECTION_ANCHORS = ['#main', '#top', '#lanes', '#board', '#podcast', '#events', '#reel', '#book', '#crew', '#faq'];
export const SITE_PATHS = ['/', '/gallery', '/admin'];
// The windows a footer link may open: target 'window:<name>'.
export const WINDOWS = { contact: 'Message the team', privacy: 'Privacy' };

// Where words show, for the labels the editor (step 12) puts beside them.
export const PLACES = {
  site: 'More than one page',
  'home/page': 'Home page', 'home/header': 'Home page, the header', 'home/footer': 'Home page, the footer',
  'home/sponsors': 'Home page, the Sponsors sections, the event cards and the board',
  'home/dock': 'Home page, the bar at the bottom of a phone', 'home/forms': 'Home page, every form',
  'home/hero': 'Home page, the top', 'home/intro': 'Home page, the line under the top', 'home/records': 'Home page, records and photos',
  'home/lanes': 'Home page, Pick your lane', 'home/board': 'Home page, the board', 'home/podcast': 'Home page, the podcast', 'home/events': 'Home page, Next starts',
  'home/reel': 'Home page, the reel', 'home/book': 'Home page, Book the Circuit', 'home/crew': 'Home page, Volunteer', 'home/faq': 'Home page, FAQ',
  'window/signup': 'The sign-up window (four steps and the pass)', 'window/photo': 'The photo permission question',
  'window/viewer': 'The photo and video viewer', 'window/privacy': 'The privacy window',
  'window/contact': 'The Message the team window',
  gallery: 'The gallery page', pay: 'The pay page',
};

const ID = { kind: 'id', label: 'Id', max: 40 };

export const META = {
  pages: {
    home: { label: 'The home page', fields: {
      title: { kind: 'text', label: 'The title in the browser tab and in search results', max: 70 },
      description: { kind: 'text', label: 'The description in search results and shared links', max: 200, empty: true } } },
    gallery: { label: 'The gallery page', fields: {
      title: { kind: 'text', label: 'The title in the browser tab and in search results', max: 70 },
      description: { kind: 'text', label: 'The description in search results and shared links', max: 200, empty: true } } },
    pay: { label: 'The pay page', fields: {
      title: { kind: 'text', label: 'The title in the browser tab', max: 70 },
      description: { kind: 'text', label: 'The description (the pay page is never listed)', max: 200, empty: true } } },
  },
  share_image: { kind: 'media', label: 'The picture shown when a page is shared: a photo from the Media tab, or none' },
  robots: { kind: 'choice', label: 'Keep the home page out of search engines until launch', choices: ['noindex, nofollow', ''] },
};

export const NAV = {
  links: { kind: 'list', label: 'The links in the header', max: 8, item: {
    id: ID,
    label: { kind: 'text', label: 'The link text', max: 30 },
    target: { kind: 'target', label: 'Where it goes' } } },
  register: { kind: 'text', label: 'The Register button in the header', max: 30 },
  banner: { kind: 'group', label: 'The announcement banner', fields: BANNER },
};

export const FOOTER = {
  columns: { kind: 'list', label: 'The footer columns, after the logo', max: 4, item: {
    id: ID,
    title: { kind: 'text', label: 'The column heading', max: 30 },
    links: { kind: 'list', label: 'The links in the column', max: 10, item: {
      id: ID,
      label: { kind: 'text', label: 'The link text', max: 40 },
      target: { kind: 'target', label: 'Where it goes, or the window it opens' } } } } },
};

// Lists the page reads. All are on the home page and read by its browser code, but one with server true, which is drawn
// on the server only and never sent to the page as it is.
export const LISTS = {
  faq: { kind: 'list', at: 'home/faq', label: 'The questions and answers, in groups', max: 12, item: {
    id: ID,
    title: { kind: 'text', label: 'The group heading', max: 60 },
    items: { kind: 'list', label: 'The questions in the group', max: 30, item: {
      id: ID,
      q: { kind: 'text', label: 'The question', max: 160 },
      a: { kind: 'text', label: 'The answer. {prize} is the prize, {minutes} how long a booked Circuit lasts', max: 1000, vars: ['prize', 'minutes'] },
      src: { kind: 'choice', label: 'Where the answer comes from (its tag)', choices: ['site', 'new', 'sample', 'ask', 'call'] } } } } },
  offers: { kind: 'list', at: 'home/book', label: 'What can be booked', max: 8, item: {
    id: ID,
    name: { kind: 'text', label: 'Who it is for', max: 40 },
    line: { kind: 'text', label: 'One line about it', max: 200 },
    base: { kind: 'number', label: 'Starting price, in dollars', min: 0, max: 100000 },
    incl: { kind: 'number', label: 'People included in the starting price', min: 1, max: 10000 } } },
  extras: { kind: 'list', at: 'home/book', label: 'Extras on the quote form', max: 12, item: {
    id: ID,
    name: { kind: 'text', label: 'The extra', max: 40 },
    price: { kind: 'number', label: 'Its price, in dollars', min: 0, max: 100000 },
    each: { kind: 'flag', label: 'Charged per person', optional: true } } },
  roles: { kind: 'list', at: 'home/crew', label: 'The volunteer roles', max: 12, item: {
    id: ID,
    name: { kind: 'text', label: 'The role', max: 40 },
    what: { kind: 'text', label: 'What the role does', max: 200 },
    need: { kind: 'number', label: 'How many each event needs', min: 1, max: 50 } } },
  prize: { kind: 'group', at: 'home/lanes', label: 'The prize', fields: {
    amount: { kind: 'number', label: 'The prize, in dollars', min: 0, max: 1000000 } } },
  circuit: { kind: 'group', at: 'home/book', label: 'A booked Circuit', fields: {
    minutes: { kind: 'number', label: 'How long a booked Circuit lasts, in minutes', min: 1, max: 600 },
    extra_person: { kind: 'number', label: 'The estimate per person over an offer, in dollars', min: 0, max: 10000 } } },
  short_cities: { kind: 'list', at: 'home/hero', label: 'Short city names: the top of the page shows the short name', max: 20, item: {
    id: ID,
    city: { kind: 'text', label: 'The city as an event gives it', max: 80 },
    short: { kind: 'text', label: 'The short name to show', max: 40 } } },
  // Step 39 (schema 8): the footer's row of round icon links, and the phone menu's. A choice's labels are what the
  // Editor calls each one.
  social: { kind: 'list', at: 'home/footer', label: 'The links to your groups and profiles, in order', max: SOCIAL_MAX, server: true, item: {
    id: ID,
    network: { kind: 'choice', label: 'The network', choices: NETWORK_IDS, labels: Object.fromEntries(NETWORK_IDS.map((k) => [k, NETWORKS[k].name])) },
    label: { kind: 'text', label: 'Its label: what a screen reader says, and what shows when someone points at the icon', max: 60 },
    url: { kind: 'social', label: 'Its address (https://)' } } },
  // Step 41 (schema 10): the places the show can be listened on, in the Podcast section, each an icon with its word beside
  // it. The episodes are not here: each is on its event (0019), and the page takes them from what it reads already.
  podcast: { kind: 'list', at: 'home/podcast', label: 'Where the show can be listened on, in order', max: SHOW_MAX, server: true, item: {
    id: ID,
    service: { kind: 'choice', label: 'Where it is', choices: SERVICE_IDS, labels: Object.fromEntries(SERVICE_IDS.map((k) => [k, SERVICES[k].name])) },
    label: { kind: 'text', label: 'The word beside its icon', max: 30 },
    url: { kind: 'podcast', label: 'The show\'s address there (https://)' } } },
  // Step 39 (schema 8): the site's sponsors, which the Sponsors sections, the event cards and the board draw from. The
  // two months are the first and the last a sponsor supports: both or neither (rules.js, monthsProblem). Drawn on the
  // server; what the event cards and the board need of it goes to the page as `sponsors` (render.js). words: the words at
  // its place are edited with it. also: the other places that link to it in the Editor.
  sponsors: { kind: 'list', at: 'home/sponsors', also: ['home/events', 'home/board'], label: 'The sponsors, in order', max: SPONSORS_MAX, server: true, words: true, months: true, item: {
    id: ID,
    name: { kind: 'text', label: 'The sponsor\'s name', max: 60 },
    logo: { kind: 'media', label: 'Their logo (shown on white)', need: 'photo' },
    link: { kind: 'url', label: 'Their site (https://)', https: true, empty: true },
    tier: { kind: 'choice', label: 'Their tier', choices: ['', ...TIERS],
      labels: { '': 'No tier', founding: 'Founding', gold: 'Gold', silver: 'Silver', bronze: 'Bronze', in_kind: 'In kind' } },
    from: { kind: 'month', label: 'First month' },
    to: { kind: 'month', label: 'Last month' } } },
};

// Every word: [key, at, label, options]. Plurals are two keys, <key>.one and <key>.other; the page picks by {n}.
const WORD_ROWS = [
  // site
  ["site.name", 'site', "The site's name, beside the logo on every page", { max: 40, browser: ['pay'] }],
  ["date.months", 'site', "Month names, January to December, separated by spaces", { max: 170, browser: ['home', 'pay'], count: 12 }],
  ["date.months_short", 'site', "Short month names, Jan to Dec, separated by spaces", { max: 94, browser: ['home', 'gallery'], count: 12 }],
  ["date.days", 'site', "Day names, Sunday to Saturday, separated by spaces", { max: 112, browser: ['pay'], count: 7 }],
  ["date.days_short", 'site', "Short day names, Sun to Sat, separated by spaces", { max: 60, browser: ['home'], count: 7 }],
  ["date.am", 'site', "After a morning time, as in 9:00 am", { max: 8, browser: ['home', 'pay'] }],
  ["date.pm", 'site', "After an afternoon or evening time, as in 4:00 pm", { max: 8, browser: ['home', 'pay'] }],
  // home/page
  ["page.skip", 'home/page', "The skip link for keyboard users, before the header", { max: 40 }],
  // home/header
  ["header.logo.label", 'home/header', "What a screen reader says for the logo link", { kind: 'label', max: 60 }],
  ["header.nav.label", 'home/header', "What a screen reader calls the header links", { kind: 'label', max: 40 }],
  ["header.menu", 'home/header', "The menu button on a phone, which opens the header's links", { max: 20 }],
  ["header.menu.close", 'home/header', "What a screen reader calls the button that closes the phone menu", { kind: 'label', max: 40 }],
  // home/hero
  ["hero.kicker", 'home/hero', "The small line above the big line", { max: 80 }],
  ["hero.title", 'home/hero', "The big line at the top. ==Gold== marks the gold words", { kind: 'rich', max: 80 }],
  ["hero.meter.pause", 'home/hero', "What a screen reader calls the button that stops the water", { kind: 'label', max: 40, browser: ['home'] }],
  ["hero.meter.play", 'home/hero', "What a screen reader calls the button that starts the water again", { kind: 'label', max: 40, browser: ['home'] }],
  ["hero.board.next", 'home/hero', "Board label over the next date", { max: 30 }],
  ["hero.board.start", 'home/hero', "Board label over the start time", { max: 30 }],
  ["hero.board.where", 'home/hero', "Board label over the place", { max: 30 }],
  ["hero.board.countdown", 'home/hero', "Board label over the countdown", { max: 30 }],
  ["hero.board.days", 'home/hero', "Under the first number of the countdown", { max: 8 }],
  ["hero.board.hours", 'home/hero', "Under the second number of the countdown", { max: 8 }],
  ["hero.board.minutes", 'home/hero', "Under the third number of the countdown", { max: 8 }],
  ["hero.board.seconds", 'home/hero', "Under the fourth number of the countdown", { max: 8 }],
  ["hero.board.entry", 'home/hero', "Board label over the price", { max: 30 }],
  ["hero.board.see", 'home/hero', "The button on the next-event card that goes to the results board", { max: 30 }],
  ["hero.coming_soon", 'home/hero', "On the board instead of a date when no event is ahead", { max: 30, browser: ['home'] }],
  ["initial.date", 'home/hero', "The next date, shown for a moment while the page loads (board and the bar at the bottom of a phone)", { max: 30 }],
  ["initial.md", 'home/hero', "The next date, short, shown for a moment while the page loads", { max: 20 }],
  ["initial.start", 'home/hero', "The start time, shown for a moment while the page loads", { max: 20 }],
  ["initial.where", 'home/hero', "The place, shown for a moment while the page loads", { max: 60 }],
  ["initial.days", 'home/hero', "The countdown, shown for a moment while the page loads", { max: 30 }],
  ["initial.price", 'home/hero', "The price, shown for a moment while the page loads (board and the bar at the bottom of a phone)", { max: 60 }],
  ["countdown.days", 'home/hero', "The countdown, two days or more ahead", { max: 30, vars: ['n'], browser: ['home'] }],
  ["countdown.tomorrow", 'home/hero', "The countdown the day before", { max: 30, browser: ['home'] }],
  ["countdown.today", 'home/hero', "The countdown on the day", { max: 30, browser: ['home'] }],
  ["countdown.past", 'home/hero', "The countdown once the date has passed", { max: 30, browser: ['home'] }],
  ["countdown.none", 'home/hero', "The countdown for an event with no date yet", { max: 40, browser: ['home'] }],
  ["price.paid", 'home/hero', "An event's price", { max: 60, vars: ['adult', 'youth'], browser: ['home'] }],
  ["price.free", 'home/hero', "A free event's price", { max: 60, browser: ['home'] }],
  ["price.hosted", 'home/hero', "A hosted event's price", { max: 60, browser: ['home'] }],
  ["price.tag.free", 'home/hero', "A short price for a free event", { max: 20, browser: ['home'] }],
  // home/intro
  ["intro.big", 'home/intro', "The big line under the hero. **Bold** marks the gold words", { kind: 'rich', max: 300 }],
  ["intro.lede", 'home/intro', "The line under it", { max: 300 }],
  ["intro.registered", 'home/intro', "Under the intro once someone has signed up on this visit", { max: 80, vars: ['code'], browser: ['home'] }],
  // home/records
  ["records.label", 'home/records', "What a screen reader calls the records strip", { kind: 'label', max: 60 }],
  ["records.hint", 'home/records', "Under the records", { max: 120 }],
  ["records.gallery_link", 'home/records', "The link to the gallery, under the photos", { kind: 'rich', max: 120 }],
  ["media.from_site", 'home/records', "Under a photo the site came with, in the viewer", { max: 80, vars: ['when'], browser: ['home', 'gallery'] }],
  ["media.recap", 'home/records', "Under a recap video with no date", { max: 40, browser: ['home', 'gallery'] }],
  ["media.slot", 'home/records', "Under a video slot with no video yet", { max: 40, browser: ['home', 'gallery'] }],
  // home/lanes
  ["lanes.kicker", 'home/lanes', "The small line over the three lanes", { max: 60 }],
  ["lanes.title", 'home/lanes', "The heading over the three lanes", { max: 80 }],
  ["lanes.first.title", 'home/lanes', "Lane 1 heading", { max: 40 }],
  ["lanes.first.text", 'home/lanes', "Lane 1 text", { max: 200 }],
  ["lanes.first.next", 'home/lanes', "Lane 1, over the next event's date and the spots left", { max: 24 }],
  ["lanes.first.button", 'home/lanes', "Lane 1 button", { max: 30 }],
  ["lanes.beat.title", 'home/lanes', "Lane 2 heading", { max: 40 }],
  ["lanes.beat.text", 'home/lanes', "Lane 2 text", { max: 200 }],
  ["lanes.beat.records", 'home/lanes', "Lane 2, over the four records", { max: 24 }],
  ["lanes.beat.button", 'home/lanes', "Lane 2 button, to the board", { max: 30 }],
  ["lanes.win.title", 'home/lanes', "Lane 3 heading", { max: 40 }],
  ["lanes.win.text", 'home/lanes', "Lane 3 text. {prize} is the prize", { kind: 'rich', max: 200, vars: ['prize'] }],
  ["lanes.win.prize", 'home/lanes', "Lane 3, over the prize", { max: 24 }],
  ["lanes.win.leader", 'home/lanes', "Lane 3, over who leads the latest board", { max: 24 }],
  ["lanes.win.button", 'home/lanes', "Lane 3 button, to the board", { max: 30 }],
  // home/board
  ["board.kicker", 'home/board', "The line over the board: {event} and {date} are the event on show", { kind: 'rich', max: 80, vars: ['event', 'date'] }],
  ["initial.event", 'home/board', "The event on the board, shown for a moment while the page loads", { max: 60, browser: ['home'] }],
  ["initial.event_date", 'home/board', "Its date, shown for a moment while the page loads", { max: 30, browser: ['home'] }],
  ["board.title", 'home/board', "The heading of the board", { max: 60 }],
  ["board.podium.label", 'home/board', "What a screen reader calls the podium", { kind: 'label', max: 60 }],
  ["board.media.title", 'home/board', "The heading over the photos under the board", { max: 80 }],
  ["board.media.more", 'home/board', "An empty photo card after some photos, in this Editor only", { max: 40, browser: ['home'] }],
  ["board.media.none", 'home/board', "The first empty photo card when there are none, in this Editor only", { max: 40, browser: ['home'] }],
  ["board.media.no_video", 'home/board', "The second empty photo card when there are none, in this Editor only", { max: 40, browser: ['home'] }],
  ["board.media.add", 'home/board', "The other empty photo cards, in this Editor only", { max: 40, browser: ['home'] }],
  ["board.media.later", 'home/board', "Under each empty photo card, in this Editor only", { max: 80, browser: ['home'] }],
  ["results.loading", 'home/board', "Read out while the results load", { max: 60, browser: ['home'] }],
  ["results.unknown", 'home/board', "The name shown for a result nobody has claimed", { max: 40, browser: ['home'] }],
  ["results.ghost.name", 'home/board', "Sizes the grey blocks while the results load", { max: 40, browser: ['home'] }],
  ["results.ghost.athlete", 'home/board', "Sizes the grey podium blocks while the results load", { max: 40, browser: ['home'] }],
  ["results.pts", 'home/board', "Points on the podium", { max: 20, vars: ['n'], browser: ['home'] }],
  ["results.hint", 'home/board', "Beside the event picker", { max: 120, browser: ['home'] }],
  ["results.event", 'home/board', "What a screen reader calls the event picker", { kind: 'label', max: 40, browser: ['home'] }],
  ["results.flag.one", 'home/board', "The line about one unclaimed result", { kind: 'rich', max: 120, vars: ['n', 'date', 'challenge'], browser: ['home'] }],
  ["results.flag.other", 'home/board', "The line about several unclaimed results", { kind: 'rich', max: 120, vars: ['n', 'date', 'challenge'], browser: ['home'] }],
  ["results.show_it", 'home/board', "The button that jumps to the unclaimed result", { max: 30, browser: ['home'] }],
  ["results.overall", 'home/board', "The heading of the overall standings", { max: 60, browser: ['home'] }],
  ["results.col.rank", 'home/board', "Column heading for the place", { max: 10, browser: ['home'] }],
  ["results.col.athlete", 'home/board', "Column heading for the name", { max: 30, browser: ['home'] }],
  ["results.col.points", 'home/board', "Column heading for the points", { max: 30, browser: ['home'] }],
  ["results.col.time", 'home/board', "Column heading for a timed challenge", { max: 30, browser: ['home'] }],
  ["results.col.reps", 'home/board', "Column heading for a counted challenge", { max: 30, browser: ['home'] }],
  ["results.unclaimed", 'home/board', "The tag on an unclaimed result", { max: 30, browser: ['home'] }],
  ["results.dnp", 'home/board', "Read out for an empty cell in the standings", { kind: 'label', max: 40, browser: ['home'] }],
  ["results.sample", 'home/board', "Under the overall standings, in this Editor only", { max: 200, browser: ['home'] }],
  ["results.by_challenge", 'home/board', "What a screen reader calls the results by challenge", { kind: 'label', max: 60, browser: ['home'] }],
  ["results.challenge", 'home/board', "What a screen reader calls the challenge tabs", { kind: 'label', max: 40, browser: ['home'] }],
  ["results.claimed", 'home/board', "The tag on a result this visitor has claimed", { max: 60, browser: ['home'] }],
  ["results.claim.none", 'home/board', "The first line under an unclaimed result", { max: 120, browser: ['home'] }],
  ["results.claim.likely", 'home/board', "The likely owner of an unclaimed result", { max: 200, vars: ['name', 'challenge'], browser: ['home'] }],
  ["results.claim.or", 'home/board', "Under an unclaimed result with no likely owner", { max: 120, browser: ['home'] }],
  ["results.claim.name", 'home/board', "The name box on a claim", { max: 40, browser: ['home'] }],
  ["results.claim.button", 'home/board', "The button that sends a claim", { max: 30, browser: ['home'] }],
  ["results.claim.assign", 'home/board', "The button that claims a result for its likely owner", { max: 60, vars: ['name'], browser: ['home'] }],
  ["results.claim.else", 'home/board', "The button for claiming it for someone else", { max: 30, browser: ['home'] }],
  ["results.claim.this", 'home/board', "The button that opens the claim box", { max: 30, browser: ['home'] }],
  ["results.claim.sent", 'home/board', "Under a claimed result. {name} ends with a full stop", { max: 160, vars: ['name'], browser: ['home'] }],
  ["results.claim.toast", 'home/board', "The note once a claim is sent. {name} ends with a full stop", { max: 160, vars: ['name'], browser: ['home'] }],
  ["results.claim.error.empty", 'home/board', "A claim with no name", { max: 120, browser: ['home'] }],
  ["results.claim.error.long", 'home/board', "A claim with too long a name", { max: 120, browser: ['home'] }],
  ["results.claim.error.taken", 'home/board', "A claim for a name already on that challenge", { max: 120, vars: ['name'], browser: ['home'] }],
  ["results.claim.error.off", 'home/board', "A claim when claiming cannot work", { max: 120, browser: ['home'] }],
  ["results.claim.error.incomplete", 'home/board', "A claim the server did not take", { max: 160, browser: ['home'] }],
  ["results.claim.error.server", 'home/board', "A claim the server could not save just now", { max: 160, browser: ['home'] }],
  ["results.claim.error.offline", 'home/board', "A claim with no connection", { max: 160, browser: ['home'] }],
  ["board.listen", 'home/board', "The button under an event's results that opens the winners' podcast episode", { max: 40, browser: ['home'] }],
  ["board.listen_to", 'home/board', "What a screen reader says for the headphones beside a winner's name", { kind: 'label', max: 80, vars: ['name'], browser: ['home'] }],
  // home/podcast
  ["podcast.kicker", 'home/podcast', "The small line above the heading", { max: 40 }],
  ["podcast.title", 'home/podcast', "The heading", { max: 80 }],
  ["podcast.words", 'home/podcast', "The words under the heading", { max: 300 }],
  ["podcast.on", 'home/podcast', "Over the links to the show", { max: 30 }],
  ["podcast.latest", 'home/podcast', "Over the winners' episodes, once an event has one", { max: 40 }],
  ["podcast.listen", 'home/podcast', "The button that opens an episode", { max: 20, browser: ['home'] }],
  ["podcast.listen_to", 'home/podcast', "What a screen reader says for that button. Keep the button's own word in it", { kind: 'label', max: 80, vars: ['episode'], browser: ['home'] }],
  // home/events
  ["events.kicker", 'home/events', "The small line over the events", { max: 60 }],
  ["events.title", 'home/events', "The heading over the events", { max: 80 }],
  ["signup.unavailable", 'home/events', "When sign-up cannot be reached (over the events, and when Register is pressed)", { max: 160, browser: ['home'] }],
  ["events.loading", 'home/events', "Read out while the events load", { max: 60, browser: ['home'] }],
  ["events.this_month", 'home/events', "The heading over events in the current month", { max: 30, browser: ['home'] }],
  ["event.venue_tbc", 'home/events', "The place of an event with no venue yet", { max: 60, browser: ['home'] }],
  ["events.card.art", 'home/events', "What a screen reader says for an event card picture", { kind: 'label', max: 120, vars: ['name'], browser: ['home'] }],
  ["events.card.starts", 'home/events', "The start time on an event card", { max: 40, vars: ['time'], browser: ['home'] }],
  ["events.card.spots_left", 'home/events', "Spots left on an event card: {n} are left of {total}", { max: 40, vars: ['n', 'total'], browser: ['home'] }],
  ["events.card.soon", 'home/events', "On an event card that is not open yet", { max: 40, browser: ['home'] }],
  ["events.card.register", 'home/events', "The register button on an event card", { max: 30, browser: ['home'] }],
  ["events.card.flyer", 'home/events', "Under an event's flyer, on its card: opens the flyers", { max: 30, browser: ['home'] }],
  ["events.card.flyer_alt", 'home/events', "What a screen reader says for a flyer with no words of its own", { kind: 'label', max: 120, vars: ['event'], browser: ['home'] }],
  ["events.sample", 'home/events', "Under the events, in this Editor only", { max: 120, browser: ['home'] }],
  ["events.schedule.title", 'home/events', "The heading over the running order", { max: 60, vars: ['date'], browser: ['home'] }],
  ["events.schedule.sample", 'home/events', "Under the sample running order, in this Editor only", { max: 200, vars: ['date'], browser: ['home'] }],
  ["events.side.title", 'home/events', "The heading of the box beside the events", { max: 60 }],
  ["events.side.text", 'home/events', "The text of the box beside the events", { max: 200 }],
  ["events.side.so_far", 'home/events', "What a screen reader calls the numbers in the box", { kind: 'label', max: 40, vars: ['date'], browser: ['home'] }],
  ["events.side.prize_label", 'home/events', "What a screen reader calls the numbers in the box when no event is ahead", { kind: 'label', max: 40, browser: ['home'] }],
  ["events.side.spots", 'home/events', "The label over the spots left", { max: 40, vars: ['date'], browser: ['home'] }],
  ["events.side.spots_left", 'home/events', "The spots left in the box", { max: 40, vars: ['left', 'cap'], browser: ['home'] }],
  ["events.side.prize", 'home/events', "The label over the prize", { max: 30 }],
  ["events.side.photo.alt", 'home/events', "What a screen reader says for the photo in the box", { kind: 'label', max: 160 }],
  ["events.side.photo.caption", 'home/events', "Under the photo in the box", { max: 120 }],
  // home/reel
  ["reel.kicker", 'home/reel', "The small line over the reel", { max: 60 }],
  ["reel.title", 'home/reel', "The heading over the reel", { max: 80 }],
  ["reel.art", 'home/reel', "What a screen reader says for the picture holding an empty video slot", { kind: 'label', max: 120, browser: ['home'] }],
  ["media.no_sound", 'home/reel', "What a screen reader says for the reel", { kind: 'label', max: 120, vars: ['caption'], browser: ['home'] }],
  ["reel.player.title", 'home/reel', "The heading of the sound player", { max: 60 }],
  ["reel.player.text", 'home/reel', "The text of the sound player", { max: 400 }],
  ["reel.player.button", 'home/reel', "The sound button: {label} is Play or Pause", { kind: 'rich', max: 40, vars: ['label'] }],
  ["reel.player.play", 'home/reel', "On the sound button while it is off", { max: 20, browser: ['home'] }],
  ["reel.player.pause", 'home/reel', "On the sound button while it plays", { max: 20, browser: ['home'] }],
  ["reel.player.volume", 'home/reel', "The label of the volume slider", { max: 30 }],
  ["reel.drone.watch", 'home/reel', "The button that opens the drone video", { max: 30, browser: ['home'] }],
  ["sound.unavailable", 'home/reel', "When the browser cannot play sound", { max: 120, browser: ['home'] }],
  ["sound.on", 'home/reel', "The note when sound starts", { max: 160, browser: ['home'] }],
  ["sound.off", 'home/reel', "The note when sound stops", { max: 60, browser: ['home'] }],
  // home/book
  ["book.kicker", 'home/book', "The small line over booking", { max: 60 }],
  ["book.title", 'home/book', "The heading over booking", { max: 80 }],
  ["book.lede", 'home/book', "The line under it. {minutes} is how long a booked Circuit lasts", { max: 300, vars: ['minutes'] }],
  ["book.offers.from", 'home/book', "The starting price of an offer", { max: 30, vars: ['price'], browser: ['home'] }],
  ["book.sample", 'home/book', "Under the offers, in this Editor only", { max: 120 }],
  ["book.case.title", 'home/book', "The heading of the example booking", { max: 60 }],
  ["book.case.text", 'home/book', "The text of the example booking", { max: 300 }],
  ["book.form.what", 'home/book', "The question over the offers in the form", { max: 60, browser: ['home'] }],
  ["book.form.offer_price", 'home/book', "Price and size of an offer in the form", { max: 60, vars: ['price', 'n'], browser: ['home'] }],
  ["book.form.circuit", 'home/book', "Under the offers in the form", { max: 120, vars: ['minutes'], browser: ['home'] }],
  ["book.form.date", 'home/book', "The date box", { max: 30, browser: ['home'] }],
  ["book.form.city", 'home/book', "The city box", { max: 30, browser: ['home'] }],
  ["book.form.people", 'home/book', "The headcount slider", { max: 60, browser: ['home'] }],
  ["book.form.who_pays", 'home/book', "The question over who pays", { max: 60, browser: ['home'] }],
  ["book.form.host", 'home/book', "The host-pays choice", { max: 80, browser: ['home'] }],
  ["book.form.guest", 'home/book', "The guests-pay choice", { max: 80, browser: ['home'] }],
  ["book.form.extras", 'home/book', "The heading over the extras", { max: 60, browser: ['home'] }],
  ["book.form.each", 'home/book', "The price of an extra charged per person", { max: 30, vars: ['price'], browser: ['home'] }],
  ["book.form.name", 'home/book', "The name box", { max: 30, browser: ['home'] }],
  ["book.form.email", 'home/book', "The email box", { max: 30, browser: ['home'] }],
  ["book.form.submit", 'home/book', "The button that sends the request", { max: 40, browser: ['home'] }],
  ["book.form.date_open", 'home/book', "In the summary when no date is picked", { max: 30, browser: ['home'] }],
  ["book.est.title", 'home/book', "The heading of the estimate", { max: 30, browser: ['home'] }],
  ["book.est.offer", 'home/book', "The first line of the estimate", { max: 120, vars: ['offer', 'minutes', 'n'], browser: ['home'] }],
  ["book.est.more", 'home/book', "The line for people over the offer", { max: 60, vars: ['n', 'price'], browser: ['home'] }],
  ["book.est.extra_each", 'home/book', "An extra charged per person", { max: 80, vars: ['extra', 'n'], browser: ['home'] }],
  ["book.est.host", 'home/book', "The total when the host pays", { max: 60, browser: ['home'] }],
  ["book.est.guest", 'home/book', "The total when guests pay", { max: 60, browser: ['home'] }],
  ["book.est.head", 'home/book', "What each guest would pay", { max: 80, vars: ['price', 'n'], browser: ['home'] }],
  ["book.est.sample", 'home/book', "Under the estimate", { max: 200, browser: ['home'] }],
  ["book.est.pick", 'home/book', "Where the estimate goes, before an offer is picked", { max: 120, browser: ['home'] }],
  ["book.summary.event", 'home/book', "The request summary when no offer is picked", { max: 40, browser: ['home'] }],
  ["book.summary.in", 'home/book', "The request summary with a city", { max: 60, vars: ['what', 'city'], browser: ['home'] }],
  ["book.summary.main", 'home/book', "The request summary, sent to the team", { max: 120, vars: ['what', 'date', 'n'], browser: ['home'] }],
  ["book.summary.host", 'home/book', "The summary when the host pays", { max: 120, browser: ['home'] }],
  ["book.summary.guest", 'home/book', "The summary when guests pay", { max: 120, browser: ['home'] }],
  ["book.summary.extras", 'home/book', "The summary of the extras", { max: 60, vars: ['extras'], browser: ['home'] }],
  ["book.summary.estimate", 'home/book', "The summary of the estimate", { max: 60, vars: ['total'], browser: ['home'] }],
  ["book.error.what", 'home/book', "A request with no offer picked", { max: 120, browser: ['home'] }],
  ["book.error.date", 'home/book', "A request with no date", { max: 120, browser: ['home'] }],
  ["book.error.past", 'home/book', "A request for a date gone by", { max: 120, browser: ['home'] }],
  ["book.error.city", 'home/book', "A request with no city", { max: 120, browser: ['home'] }],
  ["book.error.name", 'home/book', "A request with no name", { max: 120, browser: ['home'] }],
  ["book.error.email", 'home/book', "A request with no email address", { max: 120, browser: ['home'] }],
  ["book.error.incomplete", 'home/book', "A request the server did not take", { max: 160, browser: ['home'] }],
  ["book.error.server", 'home/book', "A request the server could not save just now", { max: 160, browser: ['home'] }],
  ["book.error.offline", 'home/book', "A request with no connection", { max: 160, browser: ['home'] }],
  ["book.done.title", 'home/book', "The heading once a request is sent", { max: 60, browser: ['home'] }],
  ["book.done.reply", 'home/book', "Under it", { max: 120, vars: ['email'], browser: ['home'] }],
  ["book.done.again", 'home/book', "The button for another request", { max: 40, browser: ['home'] }],
  // home/crew
  ["crew.kicker", 'home/crew', "The small line over the volunteer board", { max: 60 }],
  ["crew.title", 'home/crew', "The heading over the volunteer board", { max: 80 }],
  ["crew.lede", 'home/crew', "The line under it", { max: 200 }],
  ["crew.photo.alt", 'home/crew', "What a screen reader says for the photo", { kind: 'label', max: 160 }],
  ["crew.photo.caption", 'home/crew', "Under the photo", { max: 120 }],
  ["crew.board.event", 'home/crew', "The label over the event picker", { max: 30, browser: ['home'] }],
  ["crew.board.filled", 'home/crew', "Spots filled for the event picked", { kind: 'rich', max: 120, vars: ['have', 'need', 'event'], browser: ['home'] }],
  ["crew.board.to_fill", 'home/crew', "Spots to fill when the counts cannot be read", { kind: 'rich', max: 120, vars: ['need', 'event'], browser: ['home'] }],
  ["crew.board.filled_short", 'home/crew', "Spots filled, short", { max: 40, vars: ['have', 'need'], browser: ['home'] }],
  ["crew.role.filled", 'home/crew', "Spots filled for one role", { kind: 'rich', max: 60, vars: ['have', 'need'], browser: ['home'] }],
  ["crew.role.needed", 'home/crew', "Spots needed for one role when the counts cannot be read", { kind: 'rich', max: 60, vars: ['need'], browser: ['home'] }],
  ["crew.role.take", 'home/crew', "The button that takes a spot", { max: 30, browser: ['home'] }],
  ["crew.role.full", 'home/crew', "The tag on a full role", { max: 20, browser: ['home'] }],
  ["crew.sample", 'home/crew', "Under the roles, in this Editor only", { max: 200, browser: ['home'] }],
  ["crew.form.name", 'home/crew', "The name box", { max: 30, browser: ['home'] }],
  ["crew.form.email", 'home/crew', "The email box", { max: 30, browser: ['home'] }],
  ["crew.form.confirm", 'home/crew', "The button that takes the spot", { max: 30, browser: ['home'] }],
  ["crew.error.name", 'home/crew', "No name given", { max: 120, browser: ['home'] }],
  ["crew.error.email", 'home/crew', "No email address given", { max: 120, browser: ['home'] }],
  ["crew.done", 'home/crew', "The note once a spot is taken", { max: 120, vars: ['name', 'role', 'date'], browser: ['home'] }],
  ["crew.error.incomplete", 'home/crew', "A spot the server did not take", { max: 160, browser: ['home'] }],
  ["crew.error.server", 'home/crew', "A spot the server could not save just now", { max: 160, browser: ['home'] }],
  ["crew.error.offline", 'home/crew', "A spot with no connection", { max: 160, browser: ['home'] }],
  // home/faq
  ["faq.kicker", 'home/faq', "The small line over the FAQ", { max: 60 }],
  ["faq.title", 'home/faq', "The heading over the FAQ", { max: 80 }],
  ["faq.lede", 'home/faq', "The line under it", { max: 300 }],
  ["faq.search", 'home/faq', "The search box label", { max: 60, browser: ['home'] }],
  ["faq.search.placeholder", 'home/faq', "The hint inside the empty search box", { kind: 'label', max: 60, browser: ['home'] }],
  ["faq.sample", 'home/faq', "Under the questions, in this Editor only", { max: 300, browser: ['home'] }],
  ["faq.none", 'home/faq', "When no question matches the search. {q} is what was typed", { kind: 'rich', max: 160, vars: ['q'], browser: ['home'] }],
  ["faq.src.site", 'home/faq', "The tag on an answer taken from the old site, in this Editor only", { max: 40, browser: ['home'] }],
  ["faq.src.new", 'home/faq', "The tag on an answer about this design, in this Editor only", { max: 40, browser: ['home'] }],
  ["faq.src.sample", 'home/faq', "The tag on an answer with numbers to confirm, in this Editor only", { max: 40, browser: ['home'] }],
  ["faq.src.ask", 'home/faq', "The tag on an answer the team has to decide, in this Editor only", { max: 40, browser: ['home'] }],
  ["faq.src.call", 'home/faq', "The tag on an answer decided on the call, in this Editor only", { max: 40, browser: ['home'] }],
  ["faq.ask", 'home/faq', "Under the FAQ: {button} is the Message the team button", { kind: 'rich', max: 120, vars: ['button'] }],
  ["faq.ask.button", 'home/faq', "The Message the team button under the FAQ", { max: 40 }],
  // home/footer
  ["footer.tagline", 'home/footer', "Under the logo in the footer, one line each", { kind: 'rich', max: 300, lines: true }],
  ["footer.small", 'home/footer', "The small print at the bottom", { max: 400 }],
  ["footer.top", 'home/footer', "The link at the foot of the home page back to the top", { max: 40 }],
  ["footer.social", 'home/footer', "The heading over the icons of your groups and profiles, and the name of the icons in the phone menu", { max: 30 }],
  // home/sponsors
  ["sponsors.tier.founding", 'home/sponsors', "The heading over the founding tier", { max: 40 }],
  ["sponsors.tier.gold", 'home/sponsors', "The heading over the gold tier", { max: 40 }],
  ["sponsors.tier.silver", 'home/sponsors', "The heading over the silver tier", { max: 40 }],
  ["sponsors.tier.bronze", 'home/sponsors', "The heading over the bronze tier", { max: 40 }],
  ["sponsors.tier.in_kind", 'home/sponsors', "The heading over those who give goods or time", { max: 40 }],
  ["sponsors.thanks", 'home/sponsors', "Over an event's sponsors, on its card and on the board", { max: 40, browser: ['home'] }],
  ["sponsors.more", 'home/sponsors', "After the four logos on an event's card, when there are more", { max: 40, vars: ['n'], browser: ['home'] }],
  // home/dock
  ["dock.register", 'home/dock', "The register button in the bar at the bottom of a phone", { max: 30 }],
  // home/forms
  ["form.optional", 'home/forms', "After a box that may be left empty", { max: 20, browser: ['home'] }],
  ["form.trap", 'home/forms', "The label of the hidden box only robots fill in", { max: 40, browser: ['home'] }],
  ["form.yes", 'home/forms', "Yes, in the sign-up summary", { max: 10, browser: ['home'] }],
  ["form.no", 'home/forms', "No, in the sign-up summary", { max: 10, browser: ['home'] }],
  ["form.pick", 'home/forms', "The first line of a list of options, before one is chosen", { max: 30, browser: ['home'] }],
  ["form.answer", 'home/forms', "A question that must be answered, left empty", { max: 120, browser: ['home'] }],
  ["form.tick", 'home/forms', "A box that must be ticked, left empty", { max: 120, browser: ['home'] }],
  ["form.choose", 'home/forms', "Several choices where at least one must be chosen, none chosen", { max: 120, browser: ['home'] }],
  ["form.number", 'home/forms', "A number that is not a whole number", { max: 120, browser: ['home'] }],
  ["form.number.min", 'home/forms', "A number below the least. {min} is the least", { max: 120, vars: ['min'], browser: ['home'] }],
  ["form.number.max", 'home/forms', "A number above the most. {max} is the most", { max: 120, vars: ['max'], browser: ['home'] }],
  ["form.number.range", 'home/forms', "A number outside the least and the most", { max: 120, vars: ['min', 'max'], browser: ['home'] }],
  ["form.date", 'home/forms', "A date that is not a real day", { max: 120, browser: ['home'] }],
  ["form.date.from", 'home/forms', "A date before the earliest. {from} is the earliest", { max: 120, vars: ['from'], browser: ['home'] }],
  ["form.date.to", 'home/forms', "A date after the latest. {to} is the latest", { max: 120, vars: ['to'], browser: ['home'] }],
  ["form.date.range", 'home/forms', "A date outside the earliest and the latest", { max: 120, vars: ['from', 'to'], browser: ['home'] }],
  ["form.unanswered", 'home/forms', "A question left unanswered, in the sign-up summary", { max: 30, browser: ['home'] }],
  // window/signup
  ["signup.window.label", 'window/signup', "What a screen reader calls the sign-up window", { kind: 'label', max: 40, browser: ['home'] }],
  ["signup.close", 'window/signup', "What a screen reader calls the close button", { kind: 'label', max: 40, browser: ['home'] }],
  ["signup.rail", 'window/signup', "The step counter", { max: 30, vars: ['n', 'total'], browser: ['home'] }],
  ["signup.back", 'window/signup', "The back button", { max: 20, browser: ['home'] }],
  ["signup.continue", 'window/signup', "The next button", { max: 20, browser: ['home'] }],
  ["signup.register", 'window/signup', "The last button, which signs up", { max: 20, browser: ['home'] }],
  ["signup.toast.coming_soon", 'window/signup', "Register pressed with no event ahead", { max: 120, browser: ['home'] }],
  ["signup.toast.past", 'window/signup', "Register pressed for an event that has taken place", { max: 120, browser: ['home'] }],
  ["signup.toast.soon", 'window/signup', "Register pressed for an event not open yet", { max: 120, browser: ['home'] }],
  ["signup.unnamed", 'window/signup', "A person with no name yet, in lists of names", { max: 30, browser: ['home'] }],
  ["signup.division.adult", 'window/signup', "The adult division", { max: 20, browser: ['home'] }],
  ["signup.division.youth", 'window/signup', "The youth division", { max: 20, browser: ['home'] }],
  ["signup.step1.title", 'window/signup', "Step 1 heading", { max: 60, browser: ['home'] }],
  ["signup.step1.note", 'window/signup', "Step 1 note", { max: 200, browser: ['home'] }],
  ["signup.step1.fees", 'window/signup', "Step 1 note, the fees, for a paid event", { max: 80, vars: ['adult', 'youth'], browser: ['home'] }],
  ["signup.step1.you", 'window/signup', "The first name box", { max: 40, browser: ['home'] }],
  ["signup.step1.person", 'window/signup', "The other name boxes", { max: 40, vars: ['n'], browser: ['home'] }],
  ["signup.step1.division", 'window/signup', "The label over adult or youth", { max: 30, browser: ['home'] }],
  ["signup.step1.remove", 'window/signup', "The button that removes a person", { max: 30, browser: ['home'] }],
  ["signup.step1.add", 'window/signup', "The button that adds a person", { max: 60, browser: ['home'] }],
  ["signup.step1.error.you", 'window/signup', "Step 1 with no name", { max: 120, browser: ['home'] }],
  ["signup.step1.error.empty_row", 'window/signup', "Step 1 with an empty row", { max: 120, browser: ['home'] }],
  ["signup.step2.title", 'window/signup', "Step 2 heading", { max: 60, browser: ['home'] }],
  ["signup.step2.email", 'window/signup', "The email box", { max: 30, browser: ['home'] }],
  ["signup.step2.email.hint", 'window/signup', "Under the email box", { max: 120, browser: ['home'] }],
  ["signup.step2.phone", 'window/signup', "The phone box", { max: 30, browser: ['home'] }],
  ["signup.step2.phone.hint", 'window/signup', "Under the phone box", { max: 120, browser: ['home'] }],
  ["signup.step2.news", 'window/signup', "The news box", { max: 80, browser: ['home'] }],
  ["signup.step2.news.hint", 'window/signup', "Under the news box", { max: 160, browser: ['home'] }],
  ["signup.step2.safe", 'window/signup', "The line about what the address is for", { max: 120, browser: ['home'] }],
  ["signup.step2.privacy", 'window/signup', "The privacy button after it", { max: 30, browser: ['home'] }],
  ["signup.step2.error.email", 'window/signup', "Step 2 with no email address", { max: 120, browser: ['home'] }],
  ["signup.step3.title", 'window/signup', "Step 3 heading", { max: 60, browser: ['home'] }],
  ["signup.step3.waiver.title", 'window/signup', "The waiver heading", { max: 80, vars: ['event'], browser: ['home'] }],
  ["signup.step3.waiver.text", 'window/signup', "The waiver", { max: 2000, browser: ['home'] }],
  ["signup.step3.waiver.more", 'window/signup', "The line that opens the full waiver", { max: 60, browser: ['home'] }],
  ["signup.step3.waiver.full", 'window/signup', "The full waiver", { max: 8000, browser: ['home'] }],
  ["signup.step3.agree", 'window/signup', "The box that agrees to the waiver", { max: 120, browser: ['home'] }],
  ["signup.step3.guardian", 'window/signup', "The guardian box. {names} are the children", { max: 120, vars: ['names'], browser: ['home'] }],
  ["signup.step3.guardian.hint", 'window/signup', "Under the guardian box", { max: 120, browser: ['home'] }],
  ["signup.step3.others", 'window/signup', "For other adults on the sign-up", { max: 160, vars: ['names'], browser: ['home'] }],
  ["signup.step3.photo.title", 'window/signup', "The photo permission heading", { max: 60, browser: ['home'] }],
  ["signup.step3.photo.text", 'window/signup', "The photo advisory", { max: 2000, browser: ['home'] }],
  ["signup.step3.photo.kids", 'window/signup', "The photo message to parents, when children are signed up", { max: 2000, browser: ['home'] }],
  ["signup.step3.photo.agree", 'window/signup', "The photo permission box. {who} is me, or me and the children", { max: 300, vars: ['who'], browser: ['home'] }],
  ["signup.step3.photo.me", 'window/signup', "In the photo permission box, alone", { max: 20, browser: ['home'] }],
  ["signup.step3.photo.me_and", 'window/signup', "In the photo permission box, with children", { max: 40, vars: ['names'], browser: ['home'] }],
  ["signup.step3.photo.hint", 'window/signup', "Under the photo permission box", { max: 160, browser: ['home'] }],
  ["signup.step3.sig", 'window/signup', "The signature box", { max: 60, browser: ['home'] }],
  ["signup.step3.error.agree", 'window/signup', "Step 3 without agreeing", { max: 120, browser: ['home'] }],
  ["signup.step3.error.guardian", 'window/signup', "Step 3 without the guardian box", { max: 120, browser: ['home'] }],
  ["signup.step3.error.sig", 'window/signup', "Step 3 without a signature", { max: 120, browser: ['home'] }],
  ["signup.step4.title", 'window/signup', "Step 4 heading", { max: 60, browser: ['home'] }],
  ["signup.step4.event", 'window/signup', "The event row", { max: 30, browser: ['home'] }],
  ["signup.step4.coming", 'window/signup', "The people row", { max: 30, browser: ['home'] }],
  ["signup.step4.change", 'window/signup', "The button that goes back to a step", { max: 20, browser: ['home'] }],
  ["signup.step4.change.coming", 'window/signup', "Read out after Change, on the people row", { max: 40, browser: ['home'] }],
  ["signup.step4.change.contact", 'window/signup', "Read out after Change, on the contact row", { max: 40, browser: ['home'] }],
  ["signup.step4.change.waiver", 'window/signup', "Read out after Change, on the waiver row", { max: 40, browser: ['home'] }],
  ["signup.step4.change.photo", 'window/signup', "Read out after Change, on the photo row", { max: 40, browser: ['home'] }],
  ["signup.step4.change.answers", 'window/signup', "Read out after Change, on the answers row", { max: 40, browser: ['home'] }],
  ["signup.step4.answers", 'window/signup', "The row with the answers to the sign-up's own questions", { max: 30, browser: ['home'] }],
  ["signup.step4.pass_to", 'window/signup', "The contact row", { max: 30, browser: ['home'] }],
  ["signup.step4.updates", 'window/signup', "Under the address. {answer} is yes or no", { max: 60, vars: ['answer'], browser: ['home'] }],
  ["signup.step4.waiver", 'window/signup', "The waiver row", { max: 30, browser: ['home'] }],
  ["signup.step4.signed", 'window/signup', "Who signed", { max: 60, vars: ['name'], browser: ['home'] }],
  ["signup.step4.also_for", 'window/signup', "The children it was signed for", { max: 60, vars: ['names'], browser: ['home'] }],
  ["signup.step4.photos", 'window/signup', "The photo row", { max: 30, browser: ['home'] }],
  ["signup.step4.photo.yes", 'window/signup', "Photo permission given", { max: 40, browser: ['home'] }],
  ["signup.step4.photo.no", 'window/signup', "Photo permission not given", { max: 40, browser: ['home'] }],
  ["signup.step4.photo.note", 'window/signup', "When a privacy note was written", { max: 60, browser: ['home'] }],
  ["signup.step4.adults.one", 'window/signup', "The price line for one adult", { max: 40, vars: ['n', 'price'], browser: ['home'] }],
  ["signup.step4.adults.other", 'window/signup', "The price line for several adults", { max: 40, vars: ['n', 'price'], browser: ['home'] }],
  ["signup.step4.youth", 'window/signup', "The price line for youth", { max: 40, vars: ['n', 'price'], browser: ['home'] }],
  ["signup.step4.total", 'window/signup', "The total line", { max: 30, browser: ['home'] }],
  ["signup.step4.no_fees", 'window/signup', "Under the total", { max: 80, browser: ['home'] }],
  ["signup.step4.pay_at", 'window/signup', "How to pay", { max: 60, vars: ['total'], browser: ['home'] }],
  ["signup.step4.free", 'window/signup', "The total of a free event", { max: 20, browser: ['home'] }],
  ["signup.step4.hosted", 'window/signup', "Under the total of a hosted event", { max: 120, browser: ['home'] }],
  ["signup.step4.free_note", 'window/signup', "Under the total of a free event", { max: 120, browser: ['home'] }],
  ["signup.error.incomplete", 'window/signup', "A sign-up the server did not take", { max: 160, browser: ['home'] }],
  ["signup.error.server", 'window/signup', "A sign-up the server could not save just now", { max: 160, browser: ['home'] }],
  ["signup.error.offline", 'window/signup', "A sign-up with no connection", { max: 160, browser: ['home'] }],
  ["signup.done.title", 'window/signup', "The heading once signed up", { max: 60, browser: ['home'] }],
  ["signup.done.lead.one", 'window/signup', "Under it, for one person", { max: 120, vars: ['n', 'event', 'date'], browser: ['home'] }],
  ["signup.done.lead.other", 'window/signup', "Under it, for several people", { max: 120, vars: ['n', 'event', 'date'], browser: ['home'] }],
  ["signup.done.you", 'window/signup', "The first person, when they gave no name", { max: 20, browser: ['home'] }],
  ["signup.done.code", 'window/signup', "What a screen reader says for the check-in code", { kind: 'label', max: 60, vars: ['code'], browser: ['home'] }],
  ["signup.done.pass", 'window/signup', "The label on the pass", { max: 40, browser: ['home'] }],
  ["signup.done.checkin", 'window/signup', "The check-in time on the pass", { max: 40, vars: ['time'], browser: ['home'] }],
  ["signup.done.sent", 'window/signup', "When the pass was emailed", { max: 120, vars: ['email'], browser: ['home'] }],
  ["signup.done.owe", 'window/signup', "When paying online is on and money is owed", { max: 120, vars: ['total'], browser: ['home'] }],
  ["signup.done.pay", 'window/signup', "The link to the pay page", { max: 40, browser: ['home'] }],
  ["signup.done.next", 'window/signup', "The heading over what happens next", { max: 60, browser: ['home'] }],
  ["signup.done.next1", 'window/signup', "What happens next, 1", { max: 160, browser: ['home'] }],
  ["signup.done.next2.one", 'window/signup', "What happens next, 2, for one person", { max: 160, vars: ['n'], browser: ['home'] }],
  ["signup.done.next2.other", 'window/signup', "What happens next, 2, for several people", { max: 160, vars: ['n'], browser: ['home'] }],
  ["signup.done.next3", 'window/signup', "What happens next, 3", { max: 160, browser: ['home'] }],
  ["signup.done.copy", 'window/signup', "The button that copies the event details", { max: 40, browser: ['home'] }],
  ["signup.done.done", 'window/signup', "The button that closes the window", { max: 20, browser: ['home'] }],
  ["signup.copy.text", 'window/signup', "What the copy button copies", { max: 120, vars: ['event', 'date', 'place', 'city', 'code'], browser: ['home'] }],
  ["signup.copy.done", 'window/signup', "The note once copied", { max: 60, browser: ['home'] }],
  // window/photo
  ["photo.window.label", 'window/photo', "What a screen reader calls the photo question", { kind: 'label', max: 40, browser: ['home'] }],
  ["photo.kicker", 'window/photo', "The small line over the question", { max: 60, browser: ['home'] }],
  ["photo.title", 'window/photo', "The question", { max: 80, browser: ['home'] }],
  ["photo.close", 'window/photo', "What a screen reader calls the close button", { kind: 'label', max: 40, browser: ['home'] }],
  ["photo.note", 'window/photo', "The text under the question", { max: 300, browser: ['home'] }],
  ["photo.message", 'window/photo', "The message box", { max: 30, browser: ['home'] }],
  ["photo.safe", 'window/photo', "Where the message goes", { max: 120, browser: ['home'] }],
  ["photo.skip", 'window/photo', "The skip button", { max: 20, browser: ['home'] }],
  ["photo.send", 'window/photo', "The send button", { max: 30, browser: ['home'] }],
  ["photo.error", 'window/photo', "Send pressed with an empty box", { max: 120, browser: ['home'] }],
  // window/viewer
  ["viewer.window.label", 'window/viewer', "What a screen reader calls the photo and video viewer", { kind: 'label', max: 40, browser: ['home', 'gallery'] }],
  ["viewer.count", 'window/viewer', "Which item is open", { max: 20, vars: ['n', 'total'], browser: ['home', 'gallery'] }],
  ["viewer.flyer", 'window/viewer', "Which flyer is open", { max: 30, vars: ['n', 'total'], browser: ['home'] }],
  ["viewer.download", 'window/viewer', "Saves the flyer", { max: 20, browser: ['home'] }],
  ["viewer.share", 'window/viewer', "Shares the flyer and the event's link", { max: 20, browser: ['home'] }],
  ["viewer.copied", 'window/viewer', "Where the browser cannot share: the event's link was copied instead", { max: 60, browser: ['home'] }],
  ["viewer.close", 'window/viewer', "What a screen reader calls the close button", { kind: 'label', max: 40, browser: ['home', 'gallery'] }],
  ["viewer.art", 'window/viewer', "What a screen reader says for a video slot with no video", { kind: 'label', max: 120, browser: ['home', 'gallery'] }],
  ["viewer.prev", 'window/viewer', "What a screen reader calls the previous button", { kind: 'label', max: 30, browser: ['home', 'gallery'] }],
  ["viewer.next", 'window/viewer', "What a screen reader calls the next button", { kind: 'label', max: 30, browser: ['home', 'gallery'] }],
  // window/privacy
  ["privacy.window.label", 'window/privacy', "What a screen reader calls the privacy window", { kind: 'label', max: 40, browser: ['home'] }],
  ["privacy.kicker", 'window/privacy', "The small line over the heading", { max: 60, browser: ['home'] }],
  ["privacy.title", 'window/privacy', "The heading", { max: 60, browser: ['home'] }],
  ["privacy.close", 'window/privacy', "What a screen reader calls the close button", { kind: 'label', max: 40, browser: ['home'] }],
  ["privacy.intro", 'window/privacy', "The first paragraph", { max: 600, browser: ['home'] }],
  ["privacy.ask", 'window/privacy', "The button that opens Message the team", { max: 40, browser: ['home'] }],
  ["privacy.point.1", 'window/privacy', "Point 1, once there is a policy (may be empty)", { max: 300, empty: true, browser: ['home'] }],
  ["privacy.point.2", 'window/privacy', "Point 2 (may be empty)", { max: 300, empty: true, browser: ['home'] }],
  ["privacy.point.3", 'window/privacy', "Point 3 (may be empty)", { max: 300, empty: true, browser: ['home'] }],
  ["privacy.sample", 'window/privacy', "The last line (may be empty)", { max: 200, empty: true, browser: ['home'] }],
  // window/contact
  ["contact.window.label", 'window/contact', "What a screen reader calls the message window", { kind: 'label', max: 40, browser: ['home'] }],
  ["contact.kicker", 'window/contact', "The small line over the heading", { max: 60, browser: ['home'] }],
  ["contact.title", 'window/contact', "The heading", { max: 60, browser: ['home'] }],
  ["contact.close", 'window/contact', "What a screen reader calls the close button", { kind: 'label', max: 40, browser: ['home'] }],
  ["contact.name", 'window/contact', "The name box", { max: 30, browser: ['home'] }],
  ["contact.email", 'window/contact', "The email box", { max: 30, browser: ['home'] }],
  ["contact.email.hint", 'window/contact', "Under the email box", { max: 120, browser: ['home'] }],
  ["contact.message", 'window/contact', "The message box", { max: 30, browser: ['home'] }],
  ["contact.safe", 'window/contact', "Where the message goes", { max: 120, browser: ['home'] }],
  ["contact.cancel", 'window/contact', "The cancel button", { max: 20, browser: ['home'] }],
  ["contact.send", 'window/contact', "The send button", { max: 30, browser: ['home'] }],
  ["contact.error.name", 'window/contact', "No name given", { max: 120, browser: ['home'] }],
  ["contact.error.email", 'window/contact', "No email address given", { max: 120, browser: ['home'] }],
  ["contact.error.message", 'window/contact', "No message written", { max: 120, browser: ['home'] }],
  ["contact.error.incomplete", 'window/contact', "A message the server did not take", { max: 160, browser: ['home'] }],
  ["contact.error.server", 'window/contact', "A message the server could not save just now", { max: 160, browser: ['home'] }],
  ["contact.error.offline", 'window/contact', "A message with no connection", { max: 160, browser: ['home'] }],
  ["contact.done.title", 'window/contact', "The heading once sent", { max: 60, browser: ['home'] }],
  ["contact.done.reply", 'window/contact', "Under it", { max: 120, vars: ['email'], browser: ['home'] }],
  ["contact.done.done", 'window/contact', "The button that closes the window", { max: 20, browser: ['home'] }],
  // gallery
  ["gallery.home", 'gallery', "The link back home in the bar at the top", { max: 30 }],
  ["gallery.title", 'gallery', "The heading", { max: 60 }],
  ["gallery.lede", 'gallery', "The line under it", { max: 200 }],
  ["gallery.loading", 'gallery', "Read out while the gallery loads", { max: 60, browser: ['gallery'] }],
  ["gallery.rest", 'gallery', "The heading over photos on no event", { max: 60, browser: ['gallery'] }],
  ["gallery.empty", 'gallery', "When there is nothing in the gallery", { max: 200, browser: ['gallery'] }],
  ["gallery.noscript", 'gallery', "When the browser has JavaScript turned off", { max: 200 }],
  ["gallery.back", 'gallery', "The link back home at the bottom", { max: 60 }],
  // pay
  ["pay.title", 'pay', "The heading", { max: 60, browser: ['pay'] }],
  ["pay.card.label", 'pay', "What a screen reader calls the sign-up box", { kind: 'label', max: 40 }],
  ["pay.who", 'pay', "The label over who is signed up", { max: 30 }],
  ["pay.total", 'pay', "The label over the total", { max: 30, browser: ['pay'] }],
  ["pay.noscript", 'pay', "When the browser has JavaScript turned off", { max: 200 }],
  ["pay.back", 'pay', "The link back home at the bottom", { max: 60 }],
  ["pay.who.adults.one", 'pay', "One adult", { max: 30, vars: ['n'], browser: ['pay'] }],
  ["pay.who.adults.other", 'pay', "Several adults", { max: 30, vars: ['n'], browser: ['pay'] }],
  ["pay.who.youth", 'pay', "Youth", { max: 30, vars: ['n'], browser: ['pay'] }],
  ["pay.who.nobody", 'pay', "Nobody signed up", { max: 30, browser: ['pay'] }],
  ["pay.checkin_from", 'pay', "The check-in time beside the date", { max: 40, vars: ['time'], browser: ['pay'] }],
  ["pay.see_you", 'pay', "Signing off, with the date", { max: 80, vars: ['date'], browser: ['pay'] }],
  ["pay.see_you.anyday", 'pay', "Signing off, with no date", { max: 80, browser: ['pay'] }],
  ["pay.off", 'pay', "When paying online is off", { max: 200, browser: ['pay'] }],
  ["pay.bad_link", 'pay', "A pay link that is not complete", { max: 200, browser: ['pay'] }],
  ["pay.button", 'pay', "The pay button", { max: 60, vars: ['total'], browser: ['pay'] }],
  ["pay.again", 'pay', "The button that tries again", { max: 30, browser: ['pay'] }],
  ["pay.check_again", 'pay', "The button that checks the payment again", { max: 30, browser: ['pay'] }],
  ["pay.also.checkin", 'pay', "Under the pay button, 1", { max: 120, browser: ['pay'] }],
  ["pay.also.paypal", 'pay', "Under the pay button, 2", { max: 120, browser: ['pay'] }],
  ["pay.also.sandbox", 'pay', "Under the pay button in test mode", { max: 120, browser: ['pay'] }],
  ["pay.also.reopen", 'pay', "Back from PayPal in a tab that lost the link", { max: 120, browser: ['pay'] }],
  ["pay.paid.title", 'pay', "The heading once paid", { max: 60, browser: ['pay'] }],
  ["pay.paid.message", 'pay', "Under it, for a sign-up paid before this visit. {see_you} signs off", { max: 200, vars: ['see_you'], browser: ['pay'] }],
  ["pay.comp.message", 'pay', "A sign-up on the house", { max: 200, vars: ['see_you'], browser: ['pay'] }],
  ["pay.free.message", 'pay', "A free sign-up", { max: 200, vars: ['see_you'], browser: ['pay'] }],
  ["pay.zero.message", 'pay', "A sign-up that owes nothing", { max: 200, browser: ['pay'] }],
  ["pay.refunded.message", 'pay', "A refunded sign-up", { max: 200, browser: ['pay'] }],
  ["pay.not_unpaid.message", 'pay', "Any other sign-up that cannot be paid online", { max: 200, browser: ['pay'] }],
  ["pay.pending.message", 'pay', "A payment PayPal is still clearing", { max: 200, browser: ['pay'] }],
  ["pay.over.message", 'pay', "An event that has taken place", { max: 200, browser: ['pay'] }],
  ["pay.test.message", 'pay', "A sandbox payment on a real sign-up", { max: 300, browser: ['pay'] }],
  ["pay.flagged.already", 'pay', "A PayPal payment for a sign-up already paid another way", { max: 300, browser: ['pay'] }],
  ["pay.flagged.mismatch", 'pay', "A PayPal payment that does not match the sign-up", { max: 300, browser: ['pay'] }],
  ["pay.declined.message", 'pay', "A payment PayPal could not take", { max: 300, browser: ['pay'] }],
  ["pay.unfinished.message", 'pay', "A payment not finished at PayPal", { max: 300, browser: ['pay'] }],
  ["pay.cancel.message", 'pay', "Back from PayPal without paying", { max: 300, browser: ['pay'] }],
 // Step 50: each state's name, on its chip, and the receipt.
  ["pay.confirming.title", 'pay', "Its name: while the payment is confirmed", { max: 40, browser: ['pay'] }],
  ["pay.declined.title", 'pay', "Its name: a payment PayPal could not take", { max: 40, browser: ['pay'] }],
  ["pay.unfinished.title", 'pay', "Its name: a payment not finished at PayPal", { max: 40, browser: ['pay'] }],
  ["pay.cancel.title", 'pay', "Its name: back from PayPal without paying", { max: 40, browser: ['pay'] }],
  ["pay.pending.title", 'pay', "Its name: a payment PayPal is still clearing", { max: 40, browser: ['pay'] }],
  ["pay.flagged.title", 'pay', "Its name: a PayPal payment the team has to look at", { max: 40, browser: ['pay'] }],
  ["pay.test.title", 'pay', "Its name: a sandbox payment on a real sign-up", { max: 40, browser: ['pay'] }],
  ["pay.nothing.title", 'pay', "Its name: a sign-up with nothing to pay", { max: 40, browser: ['pay'] }],
  ["pay.refunded.title", 'pay', "Its name: a refunded sign-up", { max: 40, browser: ['pay'] }],
  ["pay.over.title", 'pay', "Its name: an event that has taken place", { max: 40, browser: ['pay'] }],
  ["pay.off.title", 'pay', "Its name: when paying online is off", { max: 40, browser: ['pay'] }],
  ["pay.not_found.title", 'pay', "Its name: a link or a payment that cannot be found", { max: 40, browser: ['pay'] }],
  ["pay.error.title", 'pay', "Its name: something went wrong", { max: 40, browser: ['pay'] }],
  ["pay.receipt.title", 'pay', "The heading of the receipt, once paid", { max: 60, browser: ['pay'] }],
  ["pay.receipt.paid", 'pay', "The label over the total on the receipt", { max: 30, browser: ['pay'] }],
  ["pay.receipt.paypal", 'pay', "The same, paid online with PayPal", { max: 30, browser: ['pay'] }],
  ["pay.confirming", 'pay', "While the payment is confirmed", { max: 80, browser: ['pay'] }],
  ["pay.busy.start", 'pay', "On the pay button while it works", { max: 40, browser: ['pay'] }],
  ["pay.busy.check", 'pay', "On the check button while it works", { max: 40, browser: ['pay'] }],
  ["pay.error.offline_info", 'pay', "The page cannot reach the site", { max: 200, browser: ['pay'] }],
  ["pay.error.paypal", 'pay', "PayPal cannot be reached", { max: 200, browser: ['pay'] }],
  ["pay.error.offline_start", 'pay', "Pay pressed with no connection", { max: 200, browser: ['pay'] }],
  ["pay.error.start", 'pay', "Pay went wrong", { max: 200, browser: ['pay'] }],
  ["pay.error.offline_capture", 'pay', "The payment cannot be confirmed with no connection", { max: 200, browser: ['pay'] }],
  ["pay.error.capture", 'pay', "PayPal did not confirm the payment", { max: 200, browser: ['pay'] }],
  ["pay.error.not_found", 'pay', "A payment that cannot be found", { max: 200, browser: ['pay'] }],
  // Step 51: paying in bitcoin. A bundle of their own, 'bitcoin': the pay page is sent them only while bitcoin is on.
  ["pay.btc.button", 'pay', "Bitcoin: the button under PayPal's", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.also", 'pay', "Bitcoin: under the buttons", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.busy", 'pay', "Bitcoin: on its button while it works", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.invoice", 'pay', "Bitcoin: the invoice's number, under the event", { max: 40, vars: ['number'], browser: ['bitcoin'] }],
  ["pay.btc.held", 'pay', "Bitcoin: under the time left", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.sats", 'pay', "Bitcoin: an amount in satoshis", { max: 40, vars: ['n'], browser: ['bitcoin'] }],
  ["pay.btc.btc", 'pay', "Bitcoin: an amount in bitcoin", { max: 40, vars: ['n'], browser: ['bitcoin'] }],
  ["pay.btc.rate", 'pay', "Bitcoin: the price of one bitcoin", { max: 40, vars: ['rate'], browser: ['bitcoin'] }],
  ["pay.btc.unit", 'pay', "Bitcoin: what a screen reader adds to the amount's button", { kind: 'label', max: 60, browser: ['bitcoin'] }],
  ["pay.btc.ways", 'pay', "Bitcoin: what a screen reader calls the two networks", { kind: 'label', max: 40, browser: ['bitcoin'] }],
  ["pay.btc.lightning", 'pay', "Bitcoin: the first network", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.onchain", 'pay', "Bitcoin: the second network", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.lightning.line", 'pay', "Bitcoin: when to choose Lightning", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.lightning.out", 'pay', "Bitcoin: the Lightning code ran out before the price did", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.onchain.line", 'pay', "Bitcoin: when to choose on-chain", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.lightning.code", 'pay', "Bitcoin: what a screen reader calls the Lightning code", { kind: 'label', max: 80, browser: ['bitcoin'] }],
  ["pay.btc.onchain.code", 'pay', "Bitcoin: what a screen reader calls the on-chain code", { kind: 'label', max: 80, browser: ['bitcoin'] }],
  ["pay.btc.copy", 'pay', "Bitcoin: the button beside the code's text", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.copied", 'pay', "Bitcoin: the same, once copied", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.copy.fail", 'pay', "Bitcoin: when the browser cannot copy", { max: 80, browser: ['bitcoin'] }],
  ["pay.btc.wallet", 'pay', "Bitcoin: the button that opens the wallet", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.stages", 'pay', "Bitcoin: what a screen reader calls the three stages", { kind: 'label', max: 40, browser: ['bitcoin'] }],
  ["pay.btc.stage.waiting", 'pay', "Bitcoin: the first stage", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.stage.seen", 'pay', "Bitcoin: the second stage", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.stage.paid", 'pay', "Bitcoin: the third stage", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.say.waiting", 'pay', "Bitcoin: what a screen reader hears when the code is shown", { max: 80, browser: ['bitcoin'] }],
  ["pay.btc.left.one", 'pay', "Bitcoin: what a screen reader hears at one minute", { max: 60, vars: ['n'], browser: ['bitcoin'] }],
  ["pay.btc.left.other", 'pay', "Bitcoin: what a screen reader hears at five minutes", { max: 60, vars: ['n'], browser: ['bitcoin'] }],
  ["pay.btc.seen", 'pay', "Bitcoin: an on-chain payment on its way", { max: 200, browser: ['bitcoin'] }],
  ["pay.btc.seen.close", 'pay', "Bitcoin: under it", { max: 200, browser: ['bitcoin'] }],
  ["pay.btc.short.title", 'pay', "Bitcoin: its name when too little came", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.short", 'pay', "Bitcoin: what came and what is missing", { max: 200, vars: ['came', 'missing'], browser: ['bitcoin'] }],
  ["pay.btc.short.rest", 'pay', "Bitcoin: how to send the rest", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.short.desk", 'pay', "Bitcoin: when the rest cannot be sent here", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.out.title", 'pay', "Bitcoin: its name when the time is up", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.out", 'pay', "Bitcoin: when the time is up", { max: 200, browser: ['bitcoin'] }],
  ["pay.btc.new", 'pay', "Bitcoin: the button that makes a new code", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.closed.title", 'pay', "Bitcoin: its name when another way to pay was started", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.closed", 'pay', "Bitcoin: when another way to pay was started", { max: 200, browser: ['bitcoin'] }],
  ["pay.btc.failed", 'pay', "Bitcoin: a payment that did not go through", { max: 200, browser: ['bitcoin'] }],
  ["pay.btc.flagged.already", 'pay', "Bitcoin: a payment for a sign-up already paid another way", { max: 300, browser: ['bitcoin'] }],
  ["pay.btc.flagged.mismatch", 'pay', "Bitcoin: a payment that does not match the sign-up", { max: 300, browser: ['bitcoin'] }],
  ["pay.btc.test.message", 'pay', "Bitcoin: a test payment on a real sign-up", { max: 300, browser: ['bitcoin'] }],
  ["pay.btc.testing", 'pay', "Bitcoin: under a code in test mode", { max: 120, browser: ['bitcoin'] }],
  ["pay.btc.elsewhere", 'pay', "Bitcoin: the link back to the other ways to pay", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.receipt.paid", 'pay', "Bitcoin: the label over the receipt's total", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.receipt.amount", 'pay', "Bitcoin: on the receipt, the amount in satoshis", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.receipt.rate", 'pay', "Bitcoin: on the receipt, the price of one bitcoin", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.receipt.network", 'pay', "Bitcoin: on the receipt, the network", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.receipt.when", 'pay', "Bitcoin: on the receipt, when it was paid", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.receipt.number", 'pay', "Bitcoin: on the receipt, its number", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.receipt.pass", 'pay', "Bitcoin: on the receipt, the pass code", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.sample", 'pay', "The sample invoice: its mark", { max: 20, browser: ['bitcoin'] }],
  ["pay.btc.sample.line", 'pay', "The sample invoice: what it is", { max: 200, browser: ['bitcoin'] }],
  ["pay.btc.sample.event", 'pay', "The sample invoice: its event", { max: 40, browser: ['bitcoin'] }],
  ["pay.btc.sample.try", 'pay', "The sample invoice: over its buttons", { max: 60, browser: ['bitcoin'] }],
  ["pay.btc.sample.pay", 'pay', "The sample invoice: the first button", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.sample.short", 'pay', "The sample invoice: the second button", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.sample.out", 'pay', "The sample invoice: the third button", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.sample.again", 'pay', "The sample invoice: the button that starts it again", { max: 30, browser: ['bitcoin'] }],
  ["pay.btc.sample.wallet", 'pay', "The sample invoice: when Open my wallet is pressed", { max: 120, browser: ['bitcoin'] }],
  // step 25: the waitlist, which the Register buttons open instead of the sign-up steps while an event is full
  ["waitlist.title", 'window/signup', "The heading of the waitlist window, when the event is full", { max: 60, browser: ['home'] }],
  ["waitlist.window.label", 'window/signup', "What a screen reader calls the waitlist window", { kind: 'label', max: 40, browser: ['home'] }],
  ["waitlist.note", 'window/signup', "Under the heading: what the waitlist is", { max: 200, browser: ['home'] }],
  ["waitlist.people", 'window/signup', "The heading over how many are coming", { max: 60, browser: ['home'] }],
  ["waitlist.adults", 'window/signup', "The box for how many adults", { max: 30, browser: ['home'] }],
  ["waitlist.youth", 'window/signup', "The box for how many youth", { max: 30, browser: ['home'] }],
  ["waitlist.people.hint", 'window/signup', "Under the two boxes", { max: 120, browser: ['home'] }],
  ["waitlist.name", 'window/signup', "The name box", { max: 40, browser: ['home'] }],
  ["waitlist.email", 'window/signup', "The email box", { max: 40, browser: ['home'] }],
  ["waitlist.email.hint", 'window/signup', "Under the email box", { max: 120, browser: ['home'] }],
  ["waitlist.phone", 'window/signup', "The phone box", { max: 40, browser: ['home'] }],
  ["waitlist.phone.hint", 'window/signup', "Under the phone box", { max: 120, browser: ['home'] }],
  ["waitlist.news", 'window/signup', "The news box", { max: 80, browser: ['home'] }],
  ["waitlist.safe", 'window/signup', "The line about privacy at the bottom", { max: 160, browser: ['home'] }],
  ["waitlist.cancel", 'window/signup', "The button that closes the window", { max: 20, browser: ['home'] }],
  ["waitlist.join", 'window/signup', "The button that joins the waitlist", { max: 40, browser: ['home'] }],
  ["waitlist.error.people", 'window/signup', "No one counted, or more than 8", { max: 120, browser: ['home'] }],
  ["waitlist.error.name", 'window/signup', "No name given", { max: 120, browser: ['home'] }],
  ["waitlist.error.email", 'window/signup', "No email address given", { max: 120, browser: ['home'] }],
  ["waitlist.error.not_ready", 'window/signup', "The waitlist is not switched on yet", { max: 160, browser: ['home'] }],
  ["waitlist.error.incomplete", 'window/signup', "A form the server did not take", { max: 160, browser: ['home'] }],
  ["waitlist.error.server", 'window/signup', "The server could not add the person just now", { max: 160, browser: ['home'] }],
  ["waitlist.error.offline", 'window/signup', "The form was sent with no connection", { max: 160, browser: ['home'] }],
  ["waitlist.done.title", 'window/signup', "The heading once on the waitlist", { max: 60, browser: ['home'] }],
  ["waitlist.done.lead", 'window/signup', "Under it", { max: 160, vars: ['event'], browser: ['home'] }],
  ["waitlist.done.done", 'window/signup', "The button that closes the window", { max: 20, browser: ['home'] }],
];

// A row's label may carry a second sentence, how to fill it in: that becomes help.
export const WORDS = Object.freeze(Object.fromEntries(WORD_ROWS.map(([key, at, text, o]) => {
  const cut = text.indexOf('. ');
  return [key, Object.freeze({
  kind: o.kind || 'text', label: cut < 0 ? text : text.slice(0, cut), help: cut < 0 ? '' : text.slice(cut + 2),
  at, max: o.max, empty: !!o.empty, vars: o.vars || [], lines: !!o.lines,
  count: o.count || 0, browser: o.browser || [],
  })];
})));

// The words a page's browser code reads, for its #sc-site data block.
export function browserWords(page) {
  return Object.keys(WORDS).filter((k) => WORDS[k].browser.includes(page));
}

// The lists a page's browser code reads.
export function browserLists(page) {
  return page === 'home' ? Object.keys(LISTS).filter((k) => !LISTS[k].server) : [];
}

// The spec as the portal's GET site answers it: plain data, no functions.
export function specJson() {
  return { schema: SCHEMA, themes: THEME_LIST, switches: SWITCHES, pages: PAGES, section_types: SECTION_TYPES,
    section_labels: SECTION_LABELS, section_anchors: SECTION_ANCHORS, site_paths: SITE_PATHS, windows: WINDOWS, places: PLACES,
    meta: META, nav: NAV, footer: FOOTER, lists: LISTS, words: WORDS,
    section_names: SECTION_NAMES, show: SHOW, show_labels: SHOW_LABELS, show_note: SHOW_NOTE, layouts: LAYOUTS,
    library: LIBRARY, library_types: LIBRARY_TYPES, library_max: LIBRARY_MAX, sections_max: SECTIONS_MAX,
    reserved_ids: RESERVED_IDS, banner: BANNER, banner_tones: BANNER_TONES,
    forms: FORMS, form_names: FORM_NAMES, question_types: QUESTION_TYPES, question_type_info: QUESTION_TYPE_INFO,
    questions_max: QUESTIONS_MAX, question_limits: QUESTION_LIMITS, ask: ASK, ask_labels: ASK_LABELS, people: PEOPLE,
    people_labels: PEOPLE_LABELS };
}

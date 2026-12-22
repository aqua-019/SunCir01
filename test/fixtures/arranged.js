// A site document that uses everything step 13 added: one of each library type, every 0.2 section, and the
// announcement banner. Made-up words only. The unit tests draw it and check it (test/site-layout.test.js,
// test/site-reserved.test.js).
//
// arrangedDocument({ photos, video, banner, layouts }) takes media ids (photos: at least four photo ids, video: a video
// id), and answers a fresh document of the current schema (3, from step 14).

import { defaultDocument } from '../../lib/site/default.js';
import { LIBRARY } from '../../lib/site/spec.js';

export const LIBRARY_CONTENT = {
  text: (m) => ({ kicker: 'Our story', heading: 'Why we race at sunset', body: 'It started with **four friends** and a stopwatch.\nNow it is a [monthly ritual](#events) on the sand.' }),
  text_image: (m) => ({ kicker: 'The course', heading: 'Sand, sea and a finish line', body: 'Every lap is 400 metres of soft sand. Bring water.', photo: m.photos[0], caption: 'The first lap, at golden hour' }),
  photos: (m) => ({ kicker: 'Moments', heading: 'From the last Circuit', photos: m.photos.slice(0, 4), captions: true }),
  video: (m) => ({ kicker: 'Watch', heading: 'One Circuit in ninety seconds', video: m.video, words: 'Filmed on the beach, **no edits**.' }),
  cta: () => ({ heading: 'Race the next sunset', words: 'Sign up takes a minute. **Kids race free.**', button: 'Register', target: 'window:signup' }),
  sponsors: () => ({ kicker: 'Thanks to', heading: 'Our sponsors', which: 'current' }),
  quote: (m) => ({ quote: 'The hardest four minutes of my month, and the best.', who: 'Jordan Test', role: 'Raced every Circuit since June', photo: m.photos[3] }),
  numbers: () => ({ kicker: 'So far', heading: 'The Circuit in numbers', numbers: [
    { id: 'races', value: '24', label: 'Races held' }, { id: 'athletes', value: '1,200', label: 'Athletes' },
    { id: 'laps', value: '9,600', label: 'Laps run' }, { id: 'sunsets', value: '24', label: 'Sunsets' },
  ] }),
};

// The site's sponsors (schema 8): none in a tier and none with months, so the section draws one plain list.
export const SPONSORS = (m) => [
  { id: 'beach-co', name: 'Beach Co', logo: m.photos[1], link: 'https://example.com/beach' },
  { id: 'dune-water', name: 'Dune Water', logo: null, link: '' },
  { id: 'tide-gym', name: 'Tide Gym', logo: m.photos[2], link: '' },
].map((s) => ({ ...s, tier: '', from: null, to: null }));

export const LIBRARY_IDS = { text: 'text-1', text_image: 'text-image-1', photos: 'photos-1', video: 'video-1', cta: 'cta-1', sponsors: 'sponsors-1', quote: 'quote-1', numbers: 'numbers-1' };

export function librarySection(type, media, { layout = null, show = 'all', id = LIBRARY_IDS[type] } = {}) {
  return { id, type, show, layout: layout || LIBRARY[type].fields && LIBRARY_LAYOUT[type], content: LIBRARY_CONTENT[type](media) };
}
const LIBRARY_LAYOUT = { text: 'narrow', text_image: 'right', photos: 'three', video: 'wide', cta: 'band', sponsors: 'row', quote: 'large', numbers: 'row' };

export function arrangedDocument(media, { banner = true, layouts = {} } = {}) {
  const doc = defaultDocument();
  const lib = Object.keys(LIBRARY_CONTENT).map((type) => librarySection(type, media, { layout: layouts[type] || null }));
  const own = doc.sections.map((s) => (layouts[s.type] ? { ...s, layout: layouts[s.type] } : s));
  // after the intro: text and image; after the records: photos and numbers; after the reel: video; before the FAQ: the
  // rest
  const at = (t) => own.find((s) => s.type === t);
  doc.sections = [at('hero'), at('intro'), lib[1], lib[0], at('records'), lib[2], lib[7], at('lanes'), at('board'), at('podcast'), at('events'),
    at('reel'), lib[3], lib[6], at('book'), lib[4], at('crew'), lib[5], at('faq')];
  doc.lists.sponsors = SPONSORS(media);
  doc.footer.columns.flatMap((c) => c.links).find((l) => l.id === 'sponsors').target = '#sponsors-1';
  if (banner) doc.nav.banner = { on: true, words: 'Registration for **Saturday** is open. [See the events](#events)', tone: 'gold', starts: null, ends: null };
  return doc;
}

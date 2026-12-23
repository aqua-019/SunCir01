// The site's four colour sets (step 28, 0.6; they replace step 14's four themes). Each has its name and one line for
// Editor Mode's Look group and the portal's own colour choice (More, Portal colours), five swatches (some of its
// tokens, as its card shows them), the colour the browser gives its own bar (theme_color, the theme-color meta: the
// set's ground, --bg; on the home page evening, --eve-0, the ground under the hero) and its stylesheet. Dusk, the
// default, has no stylesheet: its tokens are the :root block of the pages' own styles (site/templates/home.html,
// gallery.css and pay.css). Every other set is public/themes/<id>.css, which sets every one of those tokens and nothing
// else. The values are docs/design/0.6/tokens.md's, and the evening's docs/design/0.8/depth.md's.
// test/site-themes.test.js checks the swatches and theme_color against the stylesheets, and every set's contrast.
// Pure data, no imports.
//
// Adding a set: its file in public/themes/, a row here, and the contrast and screenshot tests (see docs/look.md,
// "Adding a set").

export const THEME_LIST = Object.freeze([
  Object.freeze({
    id: 'dusk',
    name: 'Dusk',
    line: 'Night navy and sand, with the sunset accent: the Start Line colours, carried on.',
    swatches: Object.freeze([
      { token: '--bg', color: '#0F1423' }, { token: '--surface-2', color: '#222838' }, { token: '--ink', color: '#F0EAE1' },
      { token: '--coral', color: '#F28058' }, { token: '--gold', color: '#F6C65B' },
    ]),
    theme_color: '#0F1423',
    evening: '#3F213C',
    stylesheet: null,
  }),
  Object.freeze({
    id: 'graphite',
    name: 'Graphite',
    line: 'Black and warm grey, with the sunset accent: the quietest.',
    swatches: Object.freeze([
      { token: '--bg', color: '#131313' }, { token: '--surface-2', color: '#282625' }, { token: '--ink', color: '#EBE9E6' },
      { token: '--coral', color: '#F28058' }, { token: '--gold', color: '#F6C65B' },
    ]),
    theme_color: '#131313',
    evening: '#2B221F',
    stylesheet: '/themes/graphite.css',
  }),
  Object.freeze({
    id: 'sunrise',
    name: 'Sunrise',
    line: 'Light sand and clay, with the sunset accent: for daytime and bright screens.',
    swatches: Object.freeze([
      { token: '--bg', color: '#F5EFE7' }, { token: '--surface-2', color: '#EDE5D9' }, { token: '--ink', color: '#241C17' },
      { token: '--coral', color: '#F28058' }, { token: '--coral-text', color: '#AF3F17' },
    ]),
    theme_color: '#F5EFE7',
    evening: '#FDE4D8',
    stylesheet: '/themes/sunrise.css',
  }),
  Object.freeze({
    id: 'high-contrast',
    name: 'High contrast',
    line: 'Black, white and gold, larger type and solid controls: the most readable.',
    swatches: Object.freeze([
      { token: '--bg', color: '#000000' }, { token: '--surface-2', color: '#1C1C1C' }, { token: '--ink', color: '#FFFFFF' },
      { token: '--coral', color: '#F28058' }, { token: '--gold', color: '#FFD400' },
    ]),
    theme_color: '#000000',
    evening: '#000000',
    stylesheet: '/themes/high-contrast.css',
  }),
]);

// A set by id; an unknown id is Dusk (the validator refuses one before it is ever drawn, and the portal's own choice
// reads an unknown stored value as Dusk).
export function themeOf(id) {
  return THEME_LIST.find((t) => t.id === id) || THEME_LIST[0];
}

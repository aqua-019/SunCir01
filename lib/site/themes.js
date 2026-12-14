// The site's ready-made themes (step 14). Each has its name and one line for Editor Mode's Look group, five swatches
// (some of its tokens, as the theme's card shows them), the colour the browser gives its own bar (theme_color, the
// theme-color meta: the theme's --bg) and its stylesheet. Start Line, the approved look, is the default and has no
// stylesheet: its tokens are the :root block of the pages' own styles (site/templates/home.html, gallery.css and
// pay.css). Every other theme is public/themes/<id>.css, which sets every one of those tokens and nothing else.
// test/site-themes.test.js checks the swatches and theme_color against the stylesheets, and every theme's contrast.
// Pure data, no imports.
//
// Adding a theme: its file in public/themes/, a row here, and the contrast and screenshot tests (see docs/themes.md,
// "Themes").

export const THEME_LIST = Object.freeze([
  Object.freeze({
    id: 'start-line',
    name: 'Start Line',
    line: 'The approved look: night navy, coral and gold, with the sun going down over the water.',
    swatches: Object.freeze([
      { token: '--bg', color: '#0E121B' }, { token: '--sea', color: '#13406C' }, { token: '--ink', color: '#F7F3ED' },
      { token: '--coral', color: '#F37149' }, { token: '--gold', color: '#FFC61A' },
    ]),
    theme_color: '#0E121B',
    stylesheet: null,
  }),
  Object.freeze({
    id: 'blue-hour',
    name: 'Blue Hour',
    line: 'After sunset: deep indigo and violet, with pink-coral and amber accents.',
    swatches: Object.freeze([
      { token: '--bg', color: '#120F24' }, { token: '--sea', color: '#3A2A6E' }, { token: '--sky-3', color: '#7A4C8F' },
      { token: '--coral', color: '#FF7A9C' }, { token: '--gold', color: '#FFB86B' },
    ]),
    theme_color: '#120F24',
    stylesheet: '/themes/blue-hour.css',
  }),
  Object.freeze({
    id: 'low-tide',
    name: 'Low Tide',
    line: 'The ocean: deep teal and sea green, with sand accents.',
    swatches: Object.freeze([
      { token: '--bg', color: '#08171A' }, { token: '--sea', color: '#0B4D51' }, { token: '--ink', color: '#F2F5F0' },
      { token: '--gold', color: '#7FE0C4' }, { token: '--coral', color: '#E9C98F' },
    ]),
    theme_color: '#08171A',
    stylesheet: '/themes/low-tide.css',
  }),
  Object.freeze({
    id: 'high-contrast',
    name: 'High contrast',
    line: 'Near-black, white and gold, with larger type: the most readable, in bright sun or for low vision.',
    swatches: Object.freeze([
      { token: '--bg', color: '#000000' }, { token: '--surface-2', color: '#1C1C1C' }, { token: '--sea', color: '#0A1A33' },
      { token: '--ink', color: '#FFFFFF' }, { token: '--gold', color: '#FFD400' },
    ]),
    theme_color: '#000000',
    stylesheet: '/themes/high-contrast.css',
  }),
]);

// A theme by id; an unknown id is Start Line (the validator refuses one before it is ever drawn).
export function themeOf(id) {
  return THEME_LIST.find((t) => t.id === id) || THEME_LIST[0];
}

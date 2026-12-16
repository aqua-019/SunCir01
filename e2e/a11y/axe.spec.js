// Accessibility: axe on every page and window in e2e/support/views.js, at the same widths as the screenshots.
//
// The gate: no serious or critical problem that known.json does not list. A problem is a rule at a place (a view): it
// fails when known.json has no entry for that rule there, or when it now covers more elements than known.json says.
// From step 21 known.json lists none (step 21 fixed the nine recorded when this check was added, in step 10), so any
// serious or critical problem on any view fails. The file is still read: an entry is a decision to live with a problem
// for a while, one entry per rule and place with a line on what it is; take it out when it is fixed (a smaller count
// is never a failure).
//
// From step 14 every public view is also checked in each new theme. From step 28 every view is checked in each of the
// four colour sets (the site's for the public views, the portal's own for the portal and Editor Mode's), and no
// color-contrast problem is allowed at all, in any view or set, whatever its impact.
//
// SC_A11Y_RECORD=1 writes what it finds to test-results/a11y-found.json as well, to help write known.json.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../support/fixtures.js';
import { VIEWS, WIDTHS } from '../support/views.js';

const KNOWN = JSON.parse(readFileSync(new URL('./known.json', import.meta.url), 'utf8')).problems;
const GATED = ['serious', 'critical'];
const RECORD = 'test-results/a11y-found.json'; // beside the runs' own folders

function record(found) {
  mkdirSync('test-results', { recursive: true });
  const all = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : [];
  writeFileSync(RECORD, JSON.stringify(all.concat(found), null, 2));
}

// A section photographed on its own is checked in home-everything, its page whole.
for (const view of VIEWS.filter((v) => v.only !== 'screens')) {
  for (const width of WIDTHS[view.kind]) {
    test(`${view.name} at ${width}`, async ({ page, request, settings }, info) => {
      await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
      const shown = await view.open({ page, request, settings });
      try {
        let axe = new AxeBuilder({ page });
        if (shown.scope) axe = axe.include(shown.scope);
        if (shown.exclude) axe = axe.exclude(shown.exclude);
        const { violations } = await axe.analyze();
        const found = violations.filter((v) => GATED.includes(v.impact)).map((v) => ({
          rule: v.id, place: view.name, width, impact: v.impact, nodes: v.nodes.length, help: v.help,
          targets: v.nodes.map((n) => n.target.join(' ')),
        }));
        await info.attach('axe-serious-and-critical.json', { body: JSON.stringify(found, null, 2), contentType: 'application/json' });
        if (process.env.SC_A11Y_RECORD === '1') record(found);
        const fresh = found.filter((f) => {
          // A view of the home page in other words (home-everything) has the home page's known problems.
          const known = KNOWN.find((k) => k.rule === f.rule && k.place === (view.known || f.place));
          return !known || f.nodes > known.nodes;
        }).map(({ rule, impact, nodes, help, targets }) => ({ rule, impact, nodes, help, targets }));
        expect(fresh, `new serious or critical problems on ${view.name} at ${width}`).toEqual([]);
        // No color-contrast problem at all, whatever its impact, in any view or colour set (step 14 for the themes; every
        // view from step 28).
        const contrast = violations.filter((v) => v.id === 'color-contrast').map((v) => ({ impact: v.impact, targets: v.nodes.map((n) => n.target.join(' ')) }));
        expect(contrast, `color-contrast in ${view.theme || view.portalSet || 'dusk'} on ${view.name} at ${width}`).toEqual([]);
      } finally {
        shown.done?.();
      }
    });
  }
}

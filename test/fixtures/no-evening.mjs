// A drawn home page without what step 46 adds to each section after the hero and to the footer (lk-eve, its two stops and
// its band: lib/site/render.js, onGround), for the tests that compare the rest of the page. test/site-evening.test.js holds
// the evening itself.
export const noEvening = (html) => html.replace(/(<(?:section|footer) class="[^"]*) lk-eve"/g, '$1"').replace(/ style="--eve:[^"]*"/g, '')
  .replace(/\n <i class="lk-band" aria-hidden="true"><\/i>/g, '');

// The ASSERT checks' canaries (step 36): for each ASSERT a browser reads, one small test that makes the fault on
// purpose and expects the check to find it, so a clean run is known to be a reading and not a blind spot. Each works
// on the kit page (/__test/kit, every component in one colour set), through the DOM and the CSSOM: an element's own
// style, or a constructed stylesheet, never a style attribute or a <style> element, which the page's CSP refuses.
// Each marks the elements it will change with an id first, reads the page, then makes the fault and reads again: the
// finding has to be new, and has to name the marked element.
// asserts.spec.js declares these among its own tests, so they run with them.

import { drawsAfter, countDraws } from './in-page.js';
import { findingsOf, layersOf, oneField, onlyTheWater, pressedInTime, wordsStayRead } from './verdicts.js';
import { wordsOverField } from './words-over-field.js';

export function canaries({ test, expect, readLook, pressOnce, pressAll, sized }) {
  const kit = async (page, width = 390) => {
    await sized(page, width);
    await page.goto('/__test/kit?set=dusk');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.lk-btn.lk-sun').first()).toBeVisible();
  };
  /** Marks, reads, makes the fault, reads again: the findings before and after, and the second reading. */
  const withFault = async (page, mark, fault) => {
    await page.evaluate(mark);
    const before = findingsOf(await readLook(page));
    await page.evaluate(fault);
    const found = await readLook(page);
    return { before, after: findingsOf(found), found };
  };
  const about = (findings, assert, mark) => findings.filter((f) => f.assert === assert && f.element.includes(mark)).map((f) => f.measured);

  test('canary: ASSERT 1 finds glass on a panel, and on what is no control', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-panel').id = 'canary-panel'; document.querySelector('.kit h1').id = 'canary-words'; },
      () => {
        document.getElementById('canary-panel').style.setProperty('backdrop-filter', 'blur(4px)');
        document.getElementById('canary-words').style.setProperty('backdrop-filter', 'blur(2px)');
      });
    expect(about(before, 1, 'canary-')).toEqual([]);
    expect(about(after, 1, 'canary-panel')).toEqual([expect.stringContaining('a panel with glass')]);
    expect(about(after, 1, 'canary-words')).toEqual([expect.stringContaining('not a control')]);
  });

  test('canary: ASSERT 2 finds a second accent-filled control, in a window and on the screen', async ({ page }) => {
    await kit(page);
    const { before, after, found } = await withFault(page,
      () => { const alert = document.querySelector('.lk-alert'); alert.id = 'canary-alert'; alert.querySelector('.lk-clear').id = 'canary-second'; },
      () => document.getElementById('canary-second').style.setProperty('background-color', 'var(--coral)'));
    const inTheWindow = (findings) => about(findings, 2, 'canary-alert').filter((measured) => measured.includes('in this window'));
    expect(inTheWindow(before)).toEqual([]);
    expect(inTheWindow(after)).toEqual([expect.stringContaining('2 accent-filled controls in this window')]);
    expect(found.still.walk.stops.some((stop) => stop.suns.some((sun) => sun.el.includes('canary-second') && sun.hit)), 'it is counted on the screen too').toBe(true);
  });

  test('canary: ASSERT 4 finds a status chip left with nothing but its colour', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-status').id = 'canary-chip'; },
      () => { document.getElementById('canary-chip').textContent = ''; });
    expect(about(before, 4, 'canary-chip')).toEqual([]);
    expect(about(after, 4, 'canary-chip')).toEqual([expect.stringContaining('a chip with no word')]);
  });

  test('canary: ASSERT 4 finds a chosen place told by its colour alone: a touch area that draws nothing is no mark', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-tabbar > [aria-current]').id = 'canary-chosen'; },
      () => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('#canary-chosen::after{content:none!important}#canary-chosen::before{content:"";position:absolute;inset:0 -7px}');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      });
    expect(about(before, 4, 'canary-chosen')).toEqual([]);
    expect(about(after, 4, 'canary-chosen')).toEqual([expect.stringContaining('chosen by colour alone')]);
  });

  test('canary: ASSERT 6 passes three glass layers and finds a fourth; the glass a layer holds is not one more, and the water\'s Pause is the page\'s own', async ({ page }) => {
    await kit(page);
    // Three bars to come, each holding a glass button of its own; one more glass thing of the page's own; and an
    // icon button on the page itself, as the water's Pause is, which is no bar. An empty block a screen
    // tall goes in first, at the top of the body: the kit's own glass is then below the first screen, however long the
    // page is.
    await page.evaluate(() => {
      const clear = document.createElement('div');
      clear.style.setProperty('height', '100vh');
      document.body.prepend(clear);
      [['canary-bar-1', 'lk-dock'], ['canary-bar-2', 'lk-dock'], ['canary-bar-3', 'lk-dock'], ['canary-own', ''], ['canary-meter', 'lk-icon']].forEach(([id, classes], n) => {
        const el = document.createElement('div');
        el.id = id;
        el.className = classes;
        if (classes === 'lk-dock') {
          // The kit takes the blur off a control inside a bar (step 44), so this one is given its own.
          const held = el.appendChild(document.createElement('button'));
          held.className = 'lk-icon';
          held.style.setProperty('backdrop-filter', 'blur(3px)', 'important');
        }
        for (const [k, v] of [['position', 'fixed'], ['left', '0'], ['top', `${n * 64}px`], ['width', '120px'], ['height', '56px'], ['z-index', '99'], ['display', 'none'], ['backdrop-filter', 'blur(3px)']]) el.style.setProperty(k, v);
        document.body.appendChild(el);
      });
    });
    const show = (...ids) => page.evaluate((list) => { for (const id of list) document.getElementById(id).style.setProperty('display', 'block'); }, ids);
    const atTop = async () => {
      const found = await readLook(page), stop = found.still.walk.stops[0];
      return { layers: layersOf(stop.glass.map((g) => found.still.glass[g.i]), found.still.hosts), elements: stop.glass.length,
        findings: findingsOf(found).filter((f) => f.assert === 6 && f.measured.includes('at scroll 0:')) };
    };
    const before = await atTop();
    expect(before.layers, 'the top of the kit page shows no glass, so the layers here are the ones this test adds').toEqual([]);
    await show('canary-bar-1', 'canary-bar-2', 'canary-own');
    const three = await atTop();
    expect(three.layers.map((l) => l.layer).sort()).toEqual(['bar', 'bar', 'page']);
    expect(three.elements, 'two bars, the button each holds, and one more of the page\'s own').toBe(before.elements + 5);
    expect(three.findings, 'three layers pass, however many elements').toEqual([]);
    await show('canary-meter');
    const withMeter = await atTop();
    expect(withMeter.layers.map((l) => [l.layer, l.rows.length]).sort(), 'the meter joins the page\'s own glass: no layer more').toEqual([['bar', 2], ['bar', 2], ['page', 2]]);
    expect(withMeter.elements).toBe(before.elements + 6);
    expect(withMeter.findings).toEqual([]);
    await show('canary-bar-3');
    const four = await atTop();
    expect(four.findings.map((f) => [f.count, f.measured])).toEqual([[4, expect.stringMatching(/^4 glass layers at once, at scroll 0: 3 bars, the page's own glass \(2 elements\); 8 glass elements in all$/)]]);
    expect(four.findings[0].element).toContain('canary-bar-3');
    expect(four.findings[0].element).toContain('the page\'s own glass: div#canary-own + div#canary-meter.lk-icon');
  });

  test('canary: ASSERT 7 finds a curve that is not a spring', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-btn.lk-clear.lk-48').id = 'canary-eased'; },
      () => document.getElementById('canary-eased').style.setProperty('transition', 'opacity 1s ease'));
    expect(about(before, 7, 'canary-eased')).toEqual([]);
    expect(about(after, 7, 'canary-eased')).toEqual([expect.stringContaining('transition opacity: ease over 1s')]);
  });

  test('canary: ASSERT 8 finds an animation that runs under reduced motion, and a sheen that is built', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-panel').id = 'canary-moving'; document.querySelector('.lk-btn.lk-sun.lk-48').id = 'canary-sheen'; },
      () => {
        document.getElementById('canary-moving').animate([{ opacity: 1 }, { opacity: 0.9 }], { duration: 600000, iterations: Infinity });
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('#canary-sheen::after{content:""!important}');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      });
    expect(about(before, 8, 'canary-')).toEqual([]);
    expect(about(after, 8, 'canary-moving')).toEqual([expect.stringContaining('an animation where none may run')]);
    expect(about(after, 8, 'canary-sheen')).toEqual([expect.stringContaining('the sheen is built')]);
  });

  test('canary: ASSERT 10 finds a saturated fill, and a picture, on a navigation link', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { const links = document.querySelectorAll('.lk-dock a'); links[0].id = 'canary-filled'; links[1].id = 'canary-pictured'; },
      () => {
        document.getElementById('canary-filled').style.setProperty('background-color', 'var(--coral)');
        document.getElementById('canary-pictured').style.setProperty('background-image', 'linear-gradient(90deg, var(--tide), var(--coral))');
      });
    expect(about(before, 10, 'canary-')).toEqual([]);
    expect(about(after, 10, 'canary-filled')).toEqual([expect.stringMatching(/chroma of 0\.15 /)]);
    expect(about(after, 10, 'canary-pictured')).toEqual([expect.stringContaining('a background image on a navigation link')]);
  });

  test('canary: ASSERT 11 finds a control whose touch is cut back to its 40 px box', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-icon').id = 'canary-small'; },
      () => document.getElementById('canary-small').style.setProperty('overflow', 'hidden'));
    expect(about(before, 11, 'canary-small')).toEqual([]);
    expect(about(after, 11, 'canary-small')).toEqual([expect.stringMatching(/^40 × 40 px to the touch \(its box 40 × 40\)/)]);
  });

  test('canary: ASSERT 11 reads a small button\'s touch, which runs past its box, and finds it once a path ends at the box', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-btn.lk-ledge.lk-32').id = 'canary-cut'; },
      () => document.getElementById('canary-cut').style.setProperty('clip-path', 'polygon(0 0, 100% 0, 100% 100%, 0 100%)'));
    expect(about(before, 11, 'canary-cut')).toEqual([]);
    expect(about(after, 11, 'canary-cut')).toEqual([expect.stringMatching(/^[\d.]+ × 32 px to the touch \(its box [\d.]+ × 32\); it has a clip-path/)]);
  });

  test('canary: ASSERT 11 reads a control whole where a bar that stays put stands over its edge', async ({ page }) => {
    await kit(page);
    const { before, after, found } = await withFault(page,
      () => { document.querySelector('.lk-btn.lk-ledge.lk-48').id = 'canary-under'; },
      () => {
        const el = document.getElementById('canary-under'), bar = document.createElement('div');
        window.scrollBy(0, el.getBoundingClientRect().top - 200);
        for (const [k, v] of [['position', 'fixed'], ['left', '0'], ['right', '0'], ['top', '180px'], ['height', '30px'], ['z-index', '99']]) bar.style.setProperty(k, v);
        document.body.appendChild(bar);
      });
    expect(about(before, 11, 'canary-under')).toEqual([]);
    expect(Object.values(found.still.targets.covered).flatMap((row) => row.such).filter((el) => el.includes('canary-under')), 'its middle is clear').toEqual([]);
    expect(about(after, 11, 'canary-under')).toEqual([]);
  });

  test('canary: ASSERT 12 finds a Clear glass button that is not a pill, and a button of no rank', async ({ page }) => {
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-btn.lk-clear.lk-48').id = 'canary-square'; document.querySelector('.lk-btn.lk-ledge.lk-48').id = 'canary-rankless'; },
      () => {
        document.getElementById('canary-square').style.setProperty('border-radius', '4px');
        document.getElementById('canary-rankless').classList.remove('lk-ledge');
      });
    expect(about(before, 12, 'canary-')).toEqual([]);
    expect(about(after, 12, 'canary-square')).toEqual([expect.stringContaining('a Clear glass button that is not a pill: radius 4px')]);
    expect(about(after, 12, 'canary-rankless')).toEqual([expect.stringContaining('a button of no rank')]);
  });

  test('canary: ASSERT 13 finds two glass controls 4 px apart', async ({ page }) => {
    await kit(page, 1440);
    const { before, after } = await withFault(page,
      () => { const pair = document.querySelectorAll('.lk-btn.lk-clear'); pair[0].id = 'canary-left'; pair[1].id = 'canary-right'; },
      () => document.getElementById('canary-left').parentElement.style.setProperty('gap', '4px'));
    const both = (findings) => findings.filter((f) => f.assert === 13 && f.element.includes('canary-left') && f.element.includes('canary-right')).map((f) => f.measured);
    expect(both(before)).toEqual([]);
    expect(both(after)).toEqual([expect.stringMatching(/^4 px apart, (side by side|one above the other)$/)]);
  });

  test('canary: ASSERT 14 finds an animation that never ends, and a canvas that keeps drawing', async ({ page }) => {
    await page.addInitScript(countDraws);
    await kit(page);
    const { before, after } = await withFault(page,
      () => { document.querySelector('.lk-well').id = 'canary-endless'; },
      () => document.getElementById('canary-endless').style.setProperty('animation', 'lk-window-in 2s linear infinite'));
    expect(about(before, 14, 'canary-endless')).toEqual([]);
    expect(about(after, 14, 'canary-endless')).toEqual([expect.stringContaining('an animation that never ends: lk-window-in')]);

    await page.evaluate(() => {
      for (const id of ['canary-drawing', 'canary-resting']) { const c = document.createElement('canvas'); c.id = id; c.width = c.height = 2; document.body.appendChild(c); }
      const ctx = document.getElementById('canary-drawing').getContext('2d');
      document.getElementById('canary-resting').getContext('2d').fillRect(0, 0, 1, 1);
      const each = () => { ctx.fillRect(0, 0, 1, 1); requestAnimationFrame(each); };
      each();
    });
    const first = await page.evaluate(drawsAfter, 3);
    const later = await page.evaluate(drawsAfter, 20);
    expect(onlyTheWater(first, later, null).map((f) => f.element), 'no canvas may move: the one that does is found').toEqual(['canvas#canary-drawing']);
    expect(onlyTheWater(first, later, 'canvas#canary-drawing'), 'as the water, it is the one set-piece').toEqual([]);
    expect(onlyTheWater(first, later, 'canvas#canary-resting').map((f) => f.measured), 'a water that stands still, and another canvas that moves').toEqual(
      [expect.stringContaining('a canvas that keeps drawing'), expect.stringContaining('the water does not move')]);
  });

  test('canary: ASSERT 19 finds two fields drawing at once, and one where none should', async ({ page }) => {
    await page.addInitScript(countDraws);
    await kit(page);
    await page.evaluate(() => {
      const each = ['sea', 'drift'].map((id) => { const c = document.createElement('canvas'); c.id = id; c.width = c.height = 2; document.body.appendChild(c); return c.getContext('2d'); });
      const step = () => { for (const ctx of each) ctx.fillRect(0, 0, 1, 1); requestAnimationFrame(step); };
      step();
    });
    const first = await page.evaluate(drawsAfter, 3), later = await page.evaluate(drawsAfter, 20);
    expect(oneField(first, later, 'sea').map((f) => f.element)).toEqual(['canvas#drift']);
    expect(oneField(first, later, '').map((f) => f.element)).toEqual(['canvas#sea', 'canvas#drift']);
  });

  test('canary: ASSERT 21 finds a ground too bright behind its words', async ({ page }) => {
    await sized(page, 390);
    await page.goto('/gallery');
    await page.waitForFunction(() => !document.querySelector('.ld'));
    expect(wordsStayRead(await wordsOverField(page), .3)).toEqual([]);
    // The page's own ground, made as light as a noon sky, with the quiet patches of it.
    await page.evaluate(() => { document.body.style.setProperty('--bg', '#9FB4C8'); document.body.style.setProperty('background', '#9FB4C8'); });
    expect(wordsStayRead(await wordsOverField(page), .3).map((f) => f.measured)).toContainEqual(expect.stringMatching(/:1 on the ground as drawn \(4\.5 needed/));
  });

  test('canary: ASSERT 17 finds a control nothing of which changes, a busy one that goes down, and one that stays down', async ({ page }) => {
    await kit(page);
    await page.evaluate(() => {
      document.querySelector('.lk-btn.lk-ledge.lk-40').id = 'canary-dead';
      document.querySelector('.lk-btn.lk-sun[aria-busy]').id = 'canary-busy';
      document.querySelector('.lk-btn.lk-clear.lk-40').id = 'canary-stuck';
    });
    const about17 = async () => findingsOf({ pressed: await pressAll(page) }).filter((f) => f.element.includes('canary-')).map((f) => [f.element.split('.')[0], f.measured]);
    expect(await about17()).toEqual([]);
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('#canary-dead::before{opacity:0!important}#canary-dead{transform:none!important;box-shadow:none!important}.canary-down{transform:scale(.5)!important}');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      document.addEventListener('pointerdown', (e) => { if (/canary-(busy|stuck)/.test(e.target.id)) e.target.classList.add('canary-down'); });
    });
    expect(await about17()).toEqual([['button#canary-dead', expect.stringContaining('nothing it draws changes')], ['button#canary-busy', expect.stringContaining('disabled or busy')], ['button#canary-stuck', expect.stringContaining('stays down')]]);
  });

  test.describe('with motion on from the start', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('canary: ASSERT 9 finds a pressed look that comes late, and a control with none', async ({ page }) => {
      await kit(page);
      await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        // The Clear button's every change waits 200 ms; the Ledge button's pressed look is taken away; and the slider's
        // thumb, a part only its rules can be read of, is given one.
        sheet.replaceSync('.lk-btn.lk-clear.lk-48{transition:all 0s linear .2s!important}'
          + '.lk-btn::before{opacity:0!important}.lk-btn.lk-ledge.lk-48,.lk-btn.lk-ledge.lk-48.lk-down{transition:none!important;transform:none!important;box-shadow:none!important}'
          + '.lk-slider.lk-down::-webkit-slider-thumb{transform:scale(1.3)}');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      });
      const slider = await pressOnce(page, 'slider', '#k-sl');
      expect(pressedInTime(slider), 'a thumb with a pressed rule of its own').toEqual([]);
      expect(slider.on).toBe('the rules for its thumb and track');
      const late = pressedInTime(await pressOnce(page, 'Clear glass button', '.lk-btn.lk-clear.lk-48')).map((f) => f.measured);
      expect(late).toEqual([expect.stringMatching(/^its pressed look came [\d.]+ ms after the press, on frame \d+ \(transform\)$/)]);
      expect(Number(/came ([\d.]+) ms/.exec(late[0])[1]), 'the 200 ms it was made to wait').toBeGreaterThanOrEqual(195);
      const none = pressedInTime(await pressOnce(page, 'Ledge button', '.lk-btn.lk-ledge.lk-48'));
      expect(none.map((f) => f.measured)).toEqual([expect.stringContaining('no pressed look')]);
    });
  });
}

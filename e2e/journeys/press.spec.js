// The press (step 47, docs/look.md "The press"): a control goes down as it is pressed and comes back up as it is let go,
// with a finger, a mouse and the keyboard; a press that turns into a scroll comes back up and does nothing; a control
// that is off or busy does not go down.
import { test, expect, homeReady } from '../support/fixtures.js';

const down = /(^| )lk-down( |$)/;

test('a press that becomes a scroll comes back up and does nothing', { tag: '@phone' }, async ({ page, browser, browserName, baseURL }) => {
  let p = page, context = null;
  if (browserName === 'chromium') {
    context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    p = await context.newPage();
  }
  await p.goto('/');
  await homeReady(p);
  const book = p.locator('.ev [data-sc-open="reg"]').first();
  await book.scrollIntoViewIfNeeded();
  await expect(book).toBeVisible();
  const box = await book.boundingBox(), x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
  const at = () => p.evaluate(() => window.scrollY), from = await at();
  if (context) {
    // A finger, by the browser's own input: down on the button, then up the page.
    const cdp = await context.newCDPSession(p), touch = (type, dy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
    await touch('touchStart', 0);
    await expect(book).toHaveClass(down);
    for (const dy of [-12, -40, -80, -120]) await touch('touchMove', dy);
    await expect(book).not.toHaveClass(down);
    await touch('touchEnd');
    await expect.poll(at).toBeGreaterThan(from + 40);
  } else {
    // WebKit has no finger to give a test: what it sends when a touch becomes a scroll, pointercancel and no click.
    const send = (type) => book.evaluate((b, [t, cx, cy]) => b.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, width: 40, height: 40, clientX: cx, clientY: cy })), [type, x, y]);
    await send('pointerdown');
    await expect(book).toHaveClass(down);
    await send('pointercancel');
    await expect(book).not.toHaveClass(down);
  }
  await p.waitForTimeout(300);
  await expect(p.locator('dialog[open]')).toHaveCount(0);
  if (context) await context.close();
});

test('the keyboard and the mouse press the same way, and a control that is off or busy stays up', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  const reg = page.locator('.ev [data-sc-open="reg"]').first();
  await reg.focus();
  await page.keyboard.down(' ');
  await expect(reg).toHaveClass(down);
  await page.keyboard.up(' ');
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(reg).not.toHaveClass(down);
  await reg.hover();
  await page.mouse.down();
  await expect(reg).toHaveClass(down);
  await page.mouse.move(5, 5);
  await expect(reg, 'the mouse left it').not.toHaveClass(down);
  await page.mouse.up();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  for (const [name, value] of [['disabled', ''], ['aria-disabled', 'true'], ['aria-busy', 'true']]) {
    await reg.evaluate((b, [n, v]) => b.setAttribute(n, v), [name, value]);
    await reg.hover({ force: true });
    await page.mouse.down();
    await page.waitForTimeout(60);
    await expect(reg, name).not.toHaveClass(down);
    await page.mouse.up();
    await reg.evaluate((b, n) => b.removeAttribute(n), name);
    await page.keyboard.press('Escape');
  }
});

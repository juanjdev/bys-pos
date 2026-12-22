import { expect, test } from '@playwright/test';
import { hasNoHorizontalScroll } from './fixtures';

const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

interface Overflow {
  tag: string;
  className: string;
  text: string;
  scrollWidth: number;
  clientWidth: number;
}

// Finds every element whose own text is wider than its box (the DESIGN.md anti-slop
// rule "No truncated text"), ignoring elements that scroll on purpose (the data
// table's horizontal-scroll wrapper) and the one component the design doc
// explicitly allows to clip after two lines (the product tile name).
async function findTextOverflow(page: { evaluate: <T>(fn: () => T) => Promise<T> }): Promise<Overflow[]> {
  return page.evaluate(() => {
    const offenders: Overflow[] = [];
    const all = document.querySelectorAll<HTMLElement>('body *');
    for (const el of all) {
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0,
      );
      if (!hasDirectText) continue;
      if (el.classList.contains('line-clamp-2')) continue;
      if (el.scrollWidth > el.clientWidth + 1) {
        offenders.push({
          tag: el.tagName,
          className: el.className,
          text: (el.textContent ?? '').trim().slice(0, 80),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
        });
      }
    }
    return offenders;
  });
}

for (const viewport of viewports) {
  test.describe(`/dev/ui (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('renders every component with no truncated or overflowing text', async ({ page }) => {
      const response = await page.goto('/dev/ui');
      // /dev/ui 404s outside development (app/(dev)/dev/ui/page.tsx), so this
      // spec only works against `next dev` (what playwright.config.ts's
      // webServer runs). Skip with a clear reason instead of failing on a
      // missing heading when run against a production build.
      test.skip(response?.status() === 404, '/dev/ui only exists in development; run against `next dev`, not a production build.');
      await expect(page.getByRole('heading', { name: 'Sistema de diseño — Buenas y Santas POS' })).toBeVisible();

      expect(await hasNoHorizontalScroll(page)).toBe(true);
      expect(await findTextOverflow(page)).toEqual([]);
    });
  });
}

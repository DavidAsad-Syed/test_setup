import { expect, type Page, test } from '@playwright/test';

/** The errors the page reports, filled in as they come. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

test('the page starts and draws the table without any error', async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto('/');

  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
  expect(errors).toEqual([]);
});

test('the picture follows a resized or very narrow window without any error', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');

  for (const size of [
    { width: 60, height: 700 },
    { width: 1000, height: 40 },
    { width: 900, height: 600 },
  ]) {
    await page.setViewportSize(size);
    await expect.poll(() => page.locator('canvas').boundingBox()).toEqual({ x: 0, y: 0, ...size });
  }
  expect(errors).toEqual([]);
});

test('without WebGL the page says so', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });

  await page.goto('/');

  await expect(page.getByRole('alert')).toContainText('needs WebGL');
});

test('R15: D serves, then the arrows move the player, without any error', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();

  // The camera follows the player. In this corner there is only the floor, where no ball goes, so it
  // changes when the player moves, and only then.
  const corner = async () => {
    const picture = await page.screenshot({ clip: { x: 0, y: 0, width: 250, height: 150 } });
    return picture.toString('base64');
  };
  let before = '';
  // Tried again if the first frame was not drawn yet.
  await expect(async () => {
    before = await corner();
    await page.waitForTimeout(500);
    expect(await corner()).toBe(before);
  }).toPass();

  // While the serve waits, the arrows only aim.
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(500);
  expect(await corner()).toBe(before);
  await page.keyboard.press('KeyD');
  await expect.poll(corner).not.toBe(before);
  expect(errors).toEqual([]);
});

test('R22: the score, the server and the level follow the match', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');

  const [score, message] = [page.locator('#score'), page.locator('#message')];
  await expect(score).toHaveText('You 0 - 0 Bot\nYour serve · Level: Normal', {
    useInnerText: true,
  });
  await expect(score).toHaveRole('status');
  await expect(message).toHaveRole('status');
  await expect(message).toBeEmpty();

  // The player serves, then stands still: whoever misses, a point is given.
  await page.keyboard.press('KeyD');
  await expect(message).toContainText('point');
  await expect(score).not.toContainText('0 - 0');
  expect(errors).toEqual([]);
});

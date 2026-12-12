import { registerUser, signIn, test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

// Bonus: "Continue watching". A complete 40 s film: 8 on the keyboard jumps
// to 32 s, past the 30 s a film needs to be listed and short of the 95% that
// makes it finished.
const FILM = "qa-subs-reel";
const KEY = `archive:${FILM}`;

async function openPlayer(page: Page) {
  const player = page.getByTestId("video-player");
  await expect(player).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("video-seek")).toBeEnabled();
  await player.evaluate((video: HTMLVideoElement) => { video.muted = true; });
  return player;
}

async function watchTo32s(page: Page) {
  await page.goto(`/watch/archive/${FILM}`);
  const player = await openPlayer(page);
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  await page.keyboard.press("8");
  await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime), { timeout: 30_000 }).toBeGreaterThan(31);
  // Play a moment, then pause: the pause saves the place.
  await player.evaluate((video: HTMLVideoElement) => video.play());
  const saved = page.waitForResponse((r) => r.url().includes(`/api/movies/${FILM}/progress`) && r.request().method() === "PUT" && r.ok());
  await player.evaluate((video: HTMLVideoElement) => new Promise<void>((resolve) => setTimeout(() => { video.pause(); resolve(); }, 500)));
  await saved;
}

test("[BONUS-3] a film left halfway is on the home page and opens where it was left", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "resume", info.project.name));
  await page.goto("/home");
  await expect(page.getByTestId("movie-grid")).toBeVisible();
  await expect(page.getByTestId("continue-row")).toHaveCount(0); // nothing started yet

  await watchTo32s(page);
  await page.goto("/home");
  const card = page.getByTestId("continue-card").and(page.locator(`[data-movie-key="${KEY}"]`));
  await expect(card).toBeVisible();
  await expect(card.getByTestId("continue-title")).toHaveText("Subtitle Reel");
  await expect(card.getByTestId("continue-left")).toContainText("1 min");
  await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", /^(7\d|8\d)$/);

  // A search is about something else: the row steps aside.
  await page.getByTestId("search-input").fill("lantern");
  await page.getByTestId("search-submit").click();
  await expect(page.getByTestId("continue-row")).toHaveCount(0);
  await page.goto("/home");

  await card.getByTestId("continue-title").click();
  await expect(page).toHaveURL(new RegExp(`/watch/archive/${FILM}$`));
  const player = await openPlayer(page);
  await expect(page.getByTestId("player-resumed")).toBeVisible();
  await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime), { timeout: 30_000 }).toBeGreaterThan(30);

  // Start over goes back to the beginning.
  await page.getByTestId("player-start-over").click();
  await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeLessThan(2);
});

test("[BONUS-3] a film taken off the row stays off, and others never see it", async ({ page, request, browser }, info) => {
  await signIn(page, await registerUser(request, "unlist", info.project.name));
  await watchTo32s(page);

  // Another viewer's home page has no row.
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await signIn(other, await registerUser(request, "stranger", info.project.name));
  await other.goto("/home");
  await expect(other.getByTestId("movie-grid")).toBeVisible();
  await expect(other.getByTestId("continue-row")).toHaveCount(0);
  await otherContext.close();

  await page.goto("/home");
  const card = page.getByTestId("continue-card").and(page.locator(`[data-movie-key="${KEY}"]`));
  await expect(card).toBeVisible();
  await card.hover();
  const removed = page.waitForResponse((r) => r.url().includes(`/api/movies/${FILM}/progress`) && r.request().method() === "DELETE");
  await card.getByTestId("continue-remove").click();
  expect((await removed).status()).toBe(204);
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("movie-grid")).toBeVisible();
  await expect(page.getByTestId("continue-row")).toHaveCount(0);
});

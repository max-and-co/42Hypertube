import type { Page } from "@playwright/test";
import { registerUser, signIn, test, expect } from "./fixtures";

const cards = (page: Page) => page.getByTestId("movie-card");

async function texts(page: Page, testId: string): Promise<string[]> {
  return (await page.getByTestId(testId).allInnerTexts()).map((t) => t.trim());
}

// The years and grade sit in a small form behind `filters-toggle`.
async function reveal(page: Page, control: string) {
  const target = page.getByTestId(control);
  if (await target.isVisible()) return;
  await page.getByTestId("filters-toggle").click();
  await expect(target).toBeVisible();
}

async function choose(page: Page, control: string, option: string) {
  await reveal(page, control);
  // The results above the filters change size as they reload: retry the
  // opening click until the list is really open (aria-expanded), then pick.
  const button = page.getByTestId(control);
  await expect(async () => {
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(button).toContainText(option);
}

async function search(page: Page, query: string) {
  await page.getByTestId("search-input").fill(query);
  await page.getByTestId("search-submit").click();
}

async function library(page: Page, request: Parameters<typeof registerUser>[0], project: string) {
  await signIn(page, await registerUser(request, "lib", project));
  await page.goto("/home");
  await expect(cards(page).first()).toBeVisible();
}

test("[LIB-1][VID-1] the library and the video pages are for signed-in users only", async ({ page }) => {
  await page.goto("/home");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/watch/archive/qa-subs-reel");
  await expect(page).toHaveURL(/\/login$/);
});

test("[LIB-2][LIB-3][LIB-9][LIB-10][LIB-11][LIB-12][LIB-13][LIB-14] without a search, popular films show as thumbnails with name, year, rating and cover", async ({ page, request }, info) => {
  await library(page, request, info.project.name);
  await expect(page.getByTestId("search-input")).toBeVisible();
  expect(await cards(page).count()).toBeGreaterThanOrEqual(12);
  const first = cards(page).first();
  await expect(first.getByTestId("movie-title")).toHaveText("Aurora Over the Harbor");
  await expect(first.getByTestId("movie-year")).toHaveText("1931");
  await expect(first.getByTestId("movie-rating")).toContainText("5.0");
  const cover = first.getByTestId("movie-cover");
  await expect(cover).toBeVisible();
  await expect(cover).toHaveAttribute("alt", "Aurora Over the Harbor");
  await expect(cover).toHaveAttribute("src", /^\/api\/movies\/thumbnail\?url=/);
  // Every card carries the four pieces of information.
  const count = await cards(page).count();
  for (const testId of ["movie-title", "movie-year", "movie-rating", "movie-cover"]) {
    expect(await page.getByTestId(testId).count(), testId).toBe(count);
  }
});

test("[INTRO-1][LIB-4][LIB-7][LIB-8][GEN-13] search results come from both sources, as thumbnails sorted by name", async ({ page, request }, info) => {
  await library(page, request, info.project.name);
  await search(page, "harbor");
  await expect(cards(page)).toHaveCount(5);
  expect(await texts(page, "movie-title")).toEqual([
    "Aurora Over the Harbor", "Foghorn Serenade", "Harbor Lights Open Movie", "Harbor of Mirrors Talk", "Zephyr Harbor",
  ]);
  const keys = await cards(page).evaluateAll((els) => els.map((el) => el.getAttribute("data-movie-key") || ""));
  expect(new Set(keys.map((k) => k.split(":")[0]))).toEqual(new Set(["archive", "peertube"]));
  // Unrated films say so instead of inventing a grade.
  await expect(cards(page).nth(2).getByTestId("movie-rating")).toContainText("N/A");

  // A search term is shown as text, never run.
  await search(page, "<img src=x onerror=window.__xss=1>");
  await expect(page.getByTestId("no-results")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("[LIB-16][LIB-17][LIB-18] the next page loads by itself on scroll, with no link to load it", async ({ page, request }, info) => {
  await library(page, request, info.project.name);
  const before = await cards(page).count();
  expect(await page.getByRole("link", { name: /next|more|load|page \d|suivant|plus/i }).count()).toBe(0);
  expect(await page.getByRole("button", { name: /next|load|more|page \d|suivant|plus/i }).count()).toBe(0);
  await page.getByTestId("scroll-sentinel").scrollIntoViewIfNeeded();
  await expect.poll(() => cards(page).count(), { timeout: 20_000 }).toBeGreaterThan(before);
  const titles = await texts(page, "movie-title");
  expect(new Set(titles).size).toBe(titles.length);
});

test("[LIB-19][LIB-20][LIB-21] sort by name, IMDb grade and year", async ({ page, request }, info) => {
  await library(page, request, info.project.name);
  await choose(page, "sort-by", "Name");
  await choose(page, "sort-dir", "Asc");
  await expect(cards(page).first().getByTestId("movie-title")).toHaveText("Animated Acorns");
  const names = await texts(page, "movie-title");
  expect(names).toEqual([...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));

  await choose(page, "sort-by", "Year");
  await expect(cards(page).first().getByTestId("movie-year")).toHaveText("1925");
  const years = (await texts(page, "movie-year")).map(Number);
  expect(years).toEqual([...years].sort((a, b) => a - b));

  // Sources carry no grade: films are ordered by grade as they load, best first.
  await choose(page, "sort-by", "IMDb");
  await choose(page, "sort-dir", "Desc");
  await expect(cards(page).first().getByTestId("movie-rating")).toContainText(/\d\.\d/);
  const ratings = await texts(page, "movie-rating");
  const grades = ratings.map((t) => parseFloat(t.replace(/[^0-9.]/g, ""))).filter((n) => !Number.isNaN(n));
  expect(grades.length).toBeGreaterThan(5);
  expect(grades).toEqual([...grades].sort((a, b) => b - a));
  expect(ratings.slice(0, grades.length).every((t) => /\d/.test(t))).toBe(true); // unrated films come last
});

test("[LIB-22][LIB-23][LIB-24][GEN-10] filter by genre, minimum IMDb grade and production year", async ({ page, request }, info) => {
  await library(page, request, info.project.name);
  await choose(page, "genre-filter", "Horror");
  await expect(cards(page)).toHaveCount(2);
  expect((await texts(page, "movie-title")).sort()).toEqual(["Lantern of Ash", "The Eleventh Door"]);

  // The grid is replaced once the new results arrive.
  const grades = async () => (await texts(page, "movie-rating")).map((t) => parseFloat(t.replace(/[^0-9.]/g, "")));
  const years = async () => (await texts(page, "movie-year")).map(Number);
  await choose(page, "genre-filter", "All genres");
  await reveal(page, "imdb-min");
  await page.getByTestId("imdb-min").fill("8.5");
  await page.getByTestId("apply-filters").click();
  await expect.poll(async () => { const g = await grades(); return g.length > 0 && g.every((n) => n >= 8.5); }).toBe(true);

  await reveal(page, "reset-filters");
  await page.getByTestId("reset-filters").click();
  await reveal(page, "year-min");
  await page.getByTestId("year-min").fill("1930");
  await page.getByTestId("year-max").fill("1939");
  await page.getByTestId("apply-filters").click();
  await expect.poll(async () => { const y = await years(); return y.length >= 5 && y.every((n) => n >= 1930 && n <= 1939); }).toBe(true);

  await reveal(page, "year-min");
  await page.getByTestId("year-min").fill("abc");
  await page.getByTestId("apply-filters").click();
  await expect(page.getByTestId("filter-error")).toBeVisible();
});

test("[LIB-15] watched and unwatched films look different and the mark persists", async ({ page, request }, info) => {
  await library(page, request, info.project.name);
  await search(page, "brass lanterns");
  await expect(cards(page)).toHaveCount(1); // the search results, not the popular list
  const card = cards(page).first();
  await expect(card).toHaveAttribute("data-watched", "false");
  await expect(card.getByTestId("watched-badge")).toHaveText(/unwatched/i);
  const saved = page.waitForResponse((r) => r.url().includes("/watched-toggle") && r.ok());
  await card.getByTestId("toggle-watched").click();
  await expect(card).toHaveAttribute("data-watched", "true");
  await saved;
  await expect(card.getByTestId("watched-badge")).toHaveText(/^watched$/i);

  await page.reload();
  await search(page, "brass lanterns");
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toHaveAttribute("data-watched", "true");
});

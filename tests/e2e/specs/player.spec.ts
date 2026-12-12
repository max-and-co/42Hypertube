import { registerUser, signIn, test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

// Bonus: the player's extras. A complete film with subtitles, so every part
// of it can be reached and there are tracks to cycle through.
async function openFilm(page: Page) {
  await page.goto("/watch/archive/qa-subs-reel");
  const player = page.getByTestId("video-player");
  await expect(player).toBeVisible({ timeout: 60_000 });
  await player.evaluate((video: HTMLVideoElement) => new Promise<void>((resolve) => {
    if (video.readyState >= 1) resolve();
    else video.addEventListener("loadedmetadata", () => resolve(), { once: true });
  }));
  await expect(page.getByTestId("video-seek")).toBeEnabled();
  return player;
}

const state = (player: ReturnType<Page["getByTestId"]>) =>
  player.evaluate((video: HTMLVideoElement) => ({
    time: video.currentTime,
    paused: video.paused,
    muted: video.muted,
    volume: video.volume,
    rate: video.playbackRate,
    subtitles: Array.from(video.textTracks).findIndex((track) => track.mode === "showing"),
  }));

test("[BONUS-2] keyboard shortcuts drive the player, but not while typing a comment", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "keys", info.project.name));
  const player = await openFilm(page);
  await player.evaluate((video: HTMLVideoElement) => { video.muted = true; });
  await page.locator("body").click({ position: { x: 1, y: 1 } });

  await page.keyboard.press("k");
  await expect.poll(async () => (await state(player)).paused).toBe(false);
  await page.keyboard.press("k");
  await expect.poll(async () => (await state(player)).paused).toBe(true);

  // The film's length as the bar knows it (a converted film's own grows as it converts).
  const duration = Number(await page.getByTestId("video-seek").getAttribute("max"));
  const near = (target: number) => async () => Math.abs((await state(player)).time - target) < 2;
  await page.keyboard.press("5");
  await expect(page.getByTestId("player-flash")).toBeVisible();
  await expect.poll(near(duration / 2), { timeout: 30_000 }).toBe(true);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(near(duration / 2 - 5), { timeout: 30_000 }).toBe(true);

  await page.keyboard.press("ArrowDown");
  expect((await state(player)).volume).toBeCloseTo(0.9, 2);
  // J, L and C are not shortcuts here.
  const unbound = await state(player);
  await page.keyboard.press("j");
  await page.keyboard.press("l");
  await page.keyboard.press("c");
  const untouched = await state(player);
  expect(Math.abs(untouched.time - unbound.time)).toBeLessThan(1);
  expect(untouched.subtitles).toBe(unbound.subtitles);

  await page.keyboard.press("?");
  await expect(page.getByTestId("player-help")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("player-help")).toHaveCount(0);

  // Typed into the comment box, the same keys do nothing to the film.
  const before = await state(player);
  await page.getByTestId("comment-input").fill("k5?");
  await page.getByTestId("comment-input").press("k");
  const after = await state(player);
  expect(after.paused).toBe(before.paused);
  expect(Math.abs(after.time - before.time)).toBeLessThan(1);
  await expect(page.getByTestId("player-help")).toHaveCount(0);
});

test("[BONUS-2] the playback speed is chosen from the bar or with < and >, and kept for the next film", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "speed", info.project.name));
  const player = await openFilm(page);

  await page.getByTestId("player-speed").click();
  await page.getByRole("option", { name: "1.5×" }).click();
  expect((await state(player)).rate).toBe(1.5);
  await page.keyboard.press(">");
  expect((await state(player)).rate).toBe(2);
  await page.keyboard.press("<");
  await page.keyboard.press("<");
  expect((await state(player)).rate).toBe(1.25);

  await page.reload();
  const again = await openFilm(page);
  expect((await state(again)).rate).toBe(1.25);
  await expect(page.getByTestId("player-speed")).toContainText("1.25×");
});

test("[BONUS-2] hovering the seek bar shows the time and a picture of that point, without moving the film", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "preview", info.project.name));
  const player = await openFilm(page);
  const before = (await state(player)).time;
  const preview = page.getByTestId("seek-preview");
  await expect(preview).toBeHidden();

  // Below the fold in a 720 px tall window: bring it into view before pointing at it.
  await page.getByTestId("video-seek").scrollIntoViewIfNeeded();
  const bar = await page.getByTestId("video-seek").boundingBox();
  if (!bar) throw new Error("no seek bar");
  await page.mouse.move(bar.x + bar.width * 0.3, bar.y + bar.height / 2);
  await expect(preview).toBeVisible();
  await expect(preview).toHaveText(/\d+:\d{2}/);
  await expect(preview).toHaveAttribute("data-picture", "true", { timeout: 20_000 });
  // The canvas holds a frame, not an empty box.
  const painted = await page.getByTestId("seek-preview-image").evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 0) return true;
    return false;
  });
  expect(painted).toBe(true);

  await page.mouse.move(bar.x + bar.width * 0.3, bar.y - 150);
  await expect(preview).toBeHidden();
  expect(Math.abs((await state(player)).time - before)).toBeLessThan(0.5);
});

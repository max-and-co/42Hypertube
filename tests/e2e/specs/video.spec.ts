import { registerUser, signIn, streamFilm, test, expect } from "./fixtures";

test("[INTRO-2][INTRO-3][INTRO-12][INTRO-13][VID-2][VID-13][VID-14] the player starts while the film is still downloading", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "play", info.project.name));
  await page.goto(`/watch/archive/${streamFilm(info.project.name)}`);
  const player = page.getByTestId("video-player");
  await expect(player).toBeVisible({ timeout: 60_000 });
  const progress = page.getByTestId("stream-progress");
  await expect(progress).toBeVisible();
  expect(Number(await progress.getAttribute("data-progress"))).toBeLessThan(1);

  const played = await player.evaluate(async (video: HTMLVideoElement) => {
    video.muted = true;
    await video.play();
    const start = Date.now();
    while (video.currentTime < 1 && Date.now() - start < 20_000) await new Promise((r) => setTimeout(r, 100));
    return { time: video.currentTime, error: video.error?.code ?? null };
  });
  expect(played.error).toBeNull();
  expect(played.time).toBeGreaterThanOrEqual(1);
  // Still downloading while it plays.
  await expect(progress).toBeVisible();
  expect(Number(await progress.getAttribute("data-progress"))).toBeLessThan(1);
});

test("[VID-3][VID-4][VID-5][VID-6][VID-7][VID-8][VID-9][VID-10] the film page shows summary, cast, year, length, grade and cover", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "info", info.project.name));
  await page.goto("/watch/archive/qa-subs-reel");
  await expect(page.getByTestId("details-title")).toHaveText("Subtitle Reel");
  await expect(page.getByTestId("details-summary")).toHaveText("Summary of Subtitle Reel.");
  await expect(page.getByTestId("details-producer")).toContainText("Producer Subtitle");
  await expect(page.getByTestId("details-director")).toContainText("Director Subtitle");
  await expect(page.getByTestId("details-cast")).toContainText("Actress One");
  await expect(page.getByTestId("details-year")).toHaveText("1950");
  await expect(page.getByTestId("details-length")).toContainText("min");
  await expect(page.getByTestId("details-rating")).toContainText(/\d\.\d/);
  await expect(page.getByTestId("details-cover")).toBeVisible();
});

test("[VID-11][VID-12][GEN-13] post a comment and see the previous ones; markup stays text", async ({ page, request }, info) => {
  const user = await signIn(page, await registerUser(request, "talk", info.project.name));
  await page.goto("/watch/archive/qa-subs-reel");
  await expect(page.getByTestId("details-title")).toBeVisible();
  const text = `Fine reel <img src=x onerror="window.__xss=1"> ${info.project.name}`;
  await page.getByTestId("comment-input").fill(text);
  await page.getByTestId("comment-submit").click();
  const mine = page.getByTestId("comment").filter({ hasText: info.project.name }).first();
  await expect(mine.getByTestId("comment-body")).toHaveText(text);
  await expect(mine.getByTestId("comment-author")).toHaveText(user.username);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

  await page.reload();
  await expect(page.getByTestId("comment").filter({ hasText: info.project.name }).first()).toBeVisible();
  await page.getByTestId("comment-input").fill("   ");
  await expect(page.getByTestId("comment-submit")).toBeDisabled();
});

test("[VID-18][VID-19] English subtitles, plus the viewer's language selected by default", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "subs", info.project.name, "fr"));
  await page.goto("/watch/archive/qa-subs-reel");
  const player = page.getByTestId("video-player");
  await expect(player).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => player.locator("track").evaluateAll((ts) => ts.map((t) => t.getAttribute("srclang")))).toEqual(expect.arrayContaining(["en", "fr"]));
  await expect(player.locator("track[default]")).toHaveCount(1);
  await expect(player.locator("track[default]")).toHaveAttribute("srclang", "fr");
  const loaded = await player.evaluate(async (video: HTMLVideoElement) => {
    const track = Array.from(video.textTracks).find((t) => t.language === "fr");
    if (!track) return 0;
    track.mode = "showing";
    const start = Date.now();
    while ((!track.cues || track.cues.length === 0) && Date.now() - start < 10_000) await new Promise((r) => setTimeout(r, 100));
    return track.cues ? track.cues.length : 0;
  });
  expect(loaded).toBeGreaterThan(0);
});

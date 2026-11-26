import { expectLayout, expectNoHorizontalOverflow, registerUser, signIn, test, expect } from "./fixtures";

// GEN-4: this file, like every spec, runs in Chromium and Firefox, desktop and 390x844.

test("[GEN-4][GEN-5][GEN-6][GEN-7][GEN-8][GEN-9][ELIM-1] every page has a header, a main section and a footer, fits a phone and keeps the console clean", async ({ page, request }, info) => {
  for (const path of ["/login", "/register", "/forgot-password", "/reset-password?token=layout-check"]) {
    await page.goto(path);
    await expectLayout(page);
    await expectNoHorizontalOverflow(page);
  }

  const other = await signIn(page, await registerUser(request, "layo", info.project.name));
  const me = await signIn(page, await registerUser(request, "layme", info.project.name));
  const pages: Array<[string, string]> = [
    ["/home", "movie-card"],
    ["/settings", "settings-save"],
    [`/users/${other.id}`, "profile-username"],
    [`/profile/${other.id}`, "profile-username"],
    ["/watch/archive/qa-subs-reel", "details-title"],
    ["/no/such/page", "not-found"],
  ];
  for (const [path, ready] of pages) {
    await page.goto(path);
    await expect(page.getByTestId(ready).first()).toBeVisible();
    await expectLayout(page);
    await expectNoHorizontalOverflow(page);
  }
  expect(me.id).toBeTruthy();
});

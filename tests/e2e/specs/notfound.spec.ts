import { expectLayout, registerUser, signIn, test, expect } from "./fixtures";

test("[GEN-5][GEN-6][GEN-7][ELIM-1] an unknown address shows the site's own not-found page, with no console error", async ({ page, request }, info) => {
  await page.goto("/this/does/not/exist");
  await expect(page.getByTestId("not-found")).toBeVisible();
  await expectLayout(page);

  await signIn(page, await registerUser(request, "nf", info.project.name));
  await page.goto("/watch-nothing");
  await expect(page.getByTestId("not-found")).toBeVisible();
  await expect(page.getByTestId("logout-button")).toBeVisible();
});

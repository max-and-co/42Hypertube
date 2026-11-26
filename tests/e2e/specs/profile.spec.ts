import { registerUser, signIn, solidPng, test, expect, uniqueName } from "./fixtures";

const PNG = solidPng();

test("[UI-15][UI-16] the language is English by default and can be switched", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "lang", info.project.name));
  await page.goto("/home");
  await expect(page.getByTestId("movie-card").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("logout-button")).toHaveText(/logout/i);

  await page.getByTestId("user-menu").click();
  await page.getByTestId("language-select").click();
  await page.getByRole("option", { name: "Français" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByTestId("logout-button")).toHaveText(/déconnexion/i);

  await expect(async () => {
    const session = await (await page.context().request.get("/api/auth/session")).json();
    expect(session.user.preferred_language).toBe("fr");
  }).toPass();
  await page.reload();
  await expect(page.getByTestId("logout-button")).toHaveText(/déconnexion/i);
});

test("[UI-17][UI-18][UI-19][GEN-10] edit e-mail, profile picture and information", async ({ page, request }, info) => {
  await signIn(page, await registerUser(request, "edit", info.project.name));
  await page.goto("/settings");
  const email = `${uniqueName("mail", info.project.name)}@example.com`;
  await page.getByTestId("settings-email").fill("not-an-email");
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-error")).toBeVisible();

  await page.getByTestId("settings-first-name").fill("Katherine");
  await page.getByTestId("settings-last-name").fill("Johnson");
  await page.getByTestId("settings-email").fill(email);
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-success")).toBeVisible();

  await page.getByTestId("avatar-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("avatar-image")).toHaveAttribute("src", /^\/api\/users\/avatars\/.+\.png$/);

  await page.getByTestId("avatar-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("avatar-error")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("settings-first-name")).toHaveValue("Katherine");
  await expect(page.getByTestId("settings-last-name")).toHaveValue("Johnson");
  await expect(page.getByTestId("settings-email")).toHaveValue(email);
  await expect(page.getByTestId("avatar-image")).toBeVisible();
});

test("[UI-20][UI-21][UI-22][UI-23] another member's profile shows picture and information, never the e-mail", async ({ page, browser, request }, info) => {
  const other = await registerUser(request, "seen", info.project.name);
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  const signedOther = await signIn(otherPage, other);
  const upload = await otherContext.request.post("/api/users/me/avatar", { multipart: { file: { name: "o.png", mimeType: "image/png", buffer: PNG } } });
  expect((await upload.json()).ok).toBe(true);
  await otherContext.close();

  await signIn(page, await registerUser(request, "look", info.project.name));
  await page.goto("/settings");
  await page.getByTestId("member-search").fill(other.username);
  await page.getByTestId("member-result").filter({ hasText: other.username }).click();
  await expect(page.getByTestId("profile-username").first()).toContainText(other.username);

  await page.goto(`/users/${signedOther.id}`);
  await expect(page.getByTestId("profile-username")).toContainText(other.username);
  await expect(page.getByTestId("profile-fullname")).toHaveText("Ada Lovelace");
  await expect(page.getByTestId("profile-avatar")).toHaveAttribute("src", /^\/api\/users\/avatars\//);
  await expect(page.getByTestId("profile-language")).toBeVisible();
  expect(await page.content()).not.toContain(other.email);
});

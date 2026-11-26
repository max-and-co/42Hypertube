import { PASSWORD, registerUser, signIn, test, expect, uniqueName } from "./fixtures";

test("[UI-1][UI-2][UI-3][UI-4][UI-5][GEN-10] register through the form, with every field required", async ({ page }, info) => {
  await page.goto("/register");
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("register-error")).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);

  const username = uniqueName("form", info.project.name);
  await page.getByTestId("register-first-name").fill("Grace");
  await page.getByTestId("register-last-name").fill("Hopper");
  await page.getByTestId("register-username").fill(username);
  await page.getByTestId("register-email").fill(`${username}@example.com`);
  await page.getByTestId("register-password").fill(PASSWORD);
  await page.getByTestId("register-confirm").fill("Mismatch99");
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("register-error")).toBeVisible();

  await page.getByTestId("register-confirm").fill(PASSWORD);
  await page.getByTestId("register-submit").click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByTestId("login-identifier").fill(username);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("movie-card").first()).toBeVisible();
});

test("[UI-11][GEN-10] log in with username and password; wrong password is refused", async ({ page, request }, info) => {
  const user = await registerUser(request, "login", info.project.name);
  await page.goto("/login");
  await page.getByTestId("login-identifier").fill(user.username);
  await page.getByTestId("login-password").fill("WrongPass1");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByTestId("login-password").fill(user.password);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/home$/);
});

for (const [provider, testId, username, ids] of [
  ["42", "oauth-42", "qa_ft_user", "[UI-7][UI-8][UI-9]"],
  ["GitHub", "oauth-github", "qa-gh-user", "[UI-7][UI-8][UI-10]"],
] as const) {
  test(`${ids} sign in with ${provider} (OmniAuth) from the login page`, async ({ page }) => {
    await page.goto("/login");
    const button = page.getByTestId(testId);
    await expect(button).toBeVisible();
    await button.click();
    await expect(page).toHaveURL(/\/home$/);
    const session = await (await page.context().request.get("/api/auth/session")).json();
    expect(session.user.username).toBe(username);
  });
}

test("[UI-12][UI-13] reset a forgotten password through the e-mailed link", async ({ page, request, playwright }, info) => {
  const user = await registerUser(request, "forgot", info.project.name);
  await page.goto("/login");
  await page.getByTestId("forgot-password-link").click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByTestId("forgot-email").fill(user.email);
  await page.getByTestId("forgot-submit").click();
  await expect(page.getByTestId("forgot-success")).toBeVisible();

  const mailpit = await playwright.request.newContext({ baseURL: "http://mailpit:8025" });
  let link = "";
  await expect(async () => {
    const found = await (await mailpit.get(`/api/v1/search?query=${encodeURIComponent(`to:${user.email}`)}`)).json();
    expect(found.messages.length).toBeGreaterThan(0);
    const message = await (await mailpit.get(`/api/v1/message/${found.messages[0].ID}`)).json();
    link = message.Text.match(/https?:\/\/\S+/)[0];
  }).toPass({ timeout: 20_000 });
  expect(link).toContain("/reset-password?token=");

  await page.goto(link);
  await page.getByTestId("reset-password").fill("Renewed2024");
  await page.getByTestId("reset-confirm").fill("Renewed2024");
  await page.getByTestId("reset-submit").click();
  await expect(page.getByTestId("reset-success")).toBeVisible();

  await page.goto("/login");
  await page.getByTestId("login-identifier").fill(user.username);
  await page.getByTestId("login-password").fill("Renewed2024");
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/home$/);
});

test("[UI-14] one click logs out, from every page of the site", async ({ page, request }, info) => {
  const user = await registerUser(request, "out", info.project.name);
  const other = await signIn(page, await registerUser(request, "outo", info.project.name));
  for (const path of ["/home", "/settings", `/users/${other.id}`, "/watch/archive/qa-subs-reel", "/forgot-password",
                      "/reset-password?token=x", "/register", "/login", "/missing-page"]) {
    await signIn(page, user);
    await page.goto(path);
    const logout = page.getByTestId("logout-button");
    await expect(logout).toBeVisible();
    await logout.click();
    await expect(page).toHaveURL(/\/login$/);
    await expect.poll(async () => (await (await page.context().request.get("/api/auth/session")).json()).authenticated,
      { message: `still signed in after logout on ${path}` }).toBe(false);
    // The login form is shown to a signed-out visitor: no bounce back to /home.
    await expect(page.getByTestId("login-submit")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  }
});

import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";

// Every test runs under the V.1 eliminatory rule: any console error or
// warning, or any uncaught page error, on any page visited, fails the test.
// Selectors follow tests/e2e/SELECTORS.md: role, accessible name, label or
// data-testid only.

export const PASSWORD = "Sesame1234";
let counter = 0;

export function uniqueName(prefix: string, project: string): string {
  const tag = project.replace(/[^a-z]/g, "").slice(0, 6);
  return `${prefix}${tag}${Date.now().toString(36).slice(-5)}${(counter++).toString(36)}`.slice(0, 30);
}

export type User = { username: string; email: string; password: string; id?: number };

export async function registerUser(request: APIRequestContext, prefix: string, project: string, language?: string): Promise<User> {
  const username = uniqueName(prefix, project);
  const user = { username, email: `${username}@example.com`, password: PASSWORD };
  const res = await request.post("/api/auth/register", {
    data: { ...user, first_name: "Ada", last_name: "Lovelace", ...(language ? { preferred_language: language } : {}) },
  });
  expect(await res.json()).toMatchObject({ ok: true });
  return user;
}

/** Log the page's browser context in (cookie set by the real login endpoint). */
export async function signIn(page: Page, user: User): Promise<User> {
  const res = await page.context().request.post("/api/auth/login", { data: { identifier: user.username, password: user.password } });
  expect(await res.json()).toMatchObject({ ok: true });
  const session = await (await page.context().request.get("/api/auth/session")).json();
  return { ...user, id: session.user.id };
}

type Fixtures = { consoleProblems: string[] };

/** Let the current page finish loading its web fonts. Leaving a page while a
 *  font is still downloading makes Firefox log the aborted download as an
 *  error: that is the test's doing (navigating at machine speed), not the site's. */
async function settle(page: Page) {
  if (page.url() === "about:blank") return;
  await page
    .evaluate(() => Promise.race([document.fonts.ready.then(() => undefined), new Promise((r) => setTimeout(r, 5000))]))
    .catch(() => undefined);
}

export const test = base.extend<Fixtures>({
  consoleProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("console", (message) => {
        // "debugger eval code" is code the test harness evaluates in the page
        // (Firefox attributes it that way), not code the site ships.
        if (message.location().url === "debugger eval code") return;
        if (message.type() === "error" || message.type() === "warning") {
          problems.push(`[console.${message.type()}] ${message.text()} @ ${page.url()}`);
        }
      });
      page.on("pageerror", (error) => problems.push(`[pageerror] ${error.message} @ ${page.url()}`));
      const goto = page.goto.bind(page);
      const reload = page.reload.bind(page);
      page.goto = async (...args: Parameters<Page["goto"]>) => { await settle(page); return goto(...args); };
      page.reload = async (...args: Parameters<Page["reload"]>) => { await settle(page); return reload(...args); };
      await use(problems);
      expect(problems, "ELIM-1: the browser console must stay clean").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** No horizontal scrolling at the current viewport (GEN-8, GEN-9). */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(0);
}

/** Header, main and footer landmarks (GEN-5, GEN-6, GEN-7). */
export async function expectLayout(page: Page) {
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  expect(await page.getByRole("banner").count()).toBe(1);
  expect(await page.getByRole("main").count()).toBe(1);
  expect(await page.getByRole("contentinfo").count()).toBe(1);
}

/** The fixture film reserved for this browser project (its download is throttled). */
export function streamFilm(project: string): string {
  return `qa-stream-${project}`;
}

/** A valid solid-colour PNG, built here so no binary fixture is needed. */
export function solidPng(width = 24, height = 24): Buffer {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const zlib = require("node:zlib");
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0)]);
  for (let x = 0; x < width; x++) row.set([200, 30, 30], 1 + x * 3);
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

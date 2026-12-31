// Read-only checks for the local production build. Requires seeded pages and a hero photo.
import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const baseURL = "http://localhost:8080";
const errors = [];
try {
  for (const saveData of [false, true]) {
    const width = saveData ? 390 : 1440;
    const page = await browser.newPage({
      baseURL,
      viewport: { width, height: 844 },
      deviceScaleFactor: saveData ? 2 : 1,
    });
    page.setDefaultTimeout(12000);
    const requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("request", (r) => requests.push(new URL(r.url()).pathname));
    await page.addInitScript((saveData) => {
      Object.defineProperty(navigator, "connection", {
        value: {
          saveData,
          effectiveType: saveData ? "3g" : "4g",
          downlink: saveData ? 1 : 10,
        },
      });
    }, saveData);
    if (saveData) {
      const client = await page.context().newCDPSession(page);
      await client.send("Network.enable");
      await client.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 120,
        downloadThroughput: 200000,
        uploadThroughput: 90000,
      });
    }
    const home = await page.goto("/");
    expect(home.headers()["cache-control"]).toContain("no-store");
    const hero = page.locator(".heroImage img").first();
    await expect(hero).toHaveAttribute("fetchpriority", "high");
    await expect
      .poll(() => hero.evaluate((i) => i.naturalWidth))
      .toBeGreaterThan(0);
    const source = await hero.evaluate((i) => new URL(i.currentSrc).pathname);
    expect(requests.filter((url) => url === source)).toHaveLength(1);
    const bundle = requests.find(
      (url) => url.startsWith("/assets/index-") && url.endsWith(".js"),
    );
    expect(
      (await page.request.get(bundle)).headers()["cache-control"],
    ).toContain("immutable");
    if (saveData) await page.getByLabel("Open menu").click();
    const link = page
      .locator(
        saveData
          ? '[role="dialog"] .hubLink, dialog .hubLink'
          : ".desktop .hubLink",
      )
      .first();
    await link.focus();
    await page.waitForTimeout(450);
    const chunks = () => requests.filter((path) => /\/Hub-.*\.js$/.test(path));
    expect(chunks()).toHaveLength(saveData ? 0 : 1);
    expect(requests.some((path) => path.startsWith("/api/v1/hub/"))).toBe(
      false,
    );
    await link.click();
    await page.waitForURL("**/performance-hub/sign-in");
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    expect(chunks()).toHaveLength(1);
    expect(requests.filter((path) => path.startsWith("/api/v1/hub/"))).toEqual([
      "/api/v1/hub/auth/session/",
    ]);
    await page.goBack();
    await expect(hero).toBeVisible();
    await page.goForward();
    await page.waitForURL("**/performance-hub/sign-in");
    await page.reload();
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await page.goto("/");
    expect(
      await page.evaluate(
        (bundle) =>
          performance.getEntriesByName(location.origin + bundle)[0]
            ?.transferSize,
        bundle,
      ),
    ).toBe(0);
    for (const slug of ["about", "programs", "skills", "community"]) {
      await page
        .locator('a[href="/' + slug + '"]:visible')
        .first()
        .click();
      await page.waitForURL("**/" + slug);
      await expect(page.locator("h1").first()).toBeVisible();
      await page.goBack();
      await expect(hero).toBeVisible();
    }
    for (
      let y = 0;
      y < (await page.evaluate(() => document.body.scrollHeight));
      y += 700
    ) {
      await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y);
      await page.waitForTimeout(80);
    }
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll(".storyPhoto img")].every(
            (i) => i.naturalWidth > 0,
          ),
        ),
      )
      .toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    console.log({
      width,
      saveData,
      hero: await hero.evaluate((i) => i.naturalWidth),
      hubRequestsIncludingReload: chunks().length,
    });
    await page.close();
  }
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}

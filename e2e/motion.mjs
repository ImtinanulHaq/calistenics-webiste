import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-gpu"],
});
try {
  for (const width of [390, 768, 1440]) {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const page = await browser.newPage({
        baseURL: "http://127.0.0.1:8080",
        viewport: { width, height: 844 },
        hasTouch: width < 1000,
        reducedMotion,
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      const cdp = await page.context().newCDPSession(page);
      if (width === 390)
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.addInitScript(() => {
        window.animations = [];
        document.addEventListener("animationstart", (e) =>
          window.animations.push(e.animationName),
        );
      });
      await page.goto("/");
      await expect(page.locator(".hero h1")).toBeVisible();
      await page.waitForTimeout(600);
      const normal = reducedMotion === "no-preference";
      expect(
        await page.evaluate(() => window.animations.includes("drive")),
      ).toBe(normal);
      const target = page.locator(".strip .tile").last();
      await target.scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      expect(
        await target.evaluate((el) => el.classList.contains("entered")),
      ).toBe(normal);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(600);
      await target.evaluate((el) =>
        el.addEventListener("animationstart", () => (window.replayed = true)),
      );
      await target.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => !!window.replayed)).toBe(false);
      await page.evaluate(() => window.scrollTo(0, 0));
      const menu = page.getByRole("button", { name: "Open menu" });
      if (await menu.isVisible()) {
        await menu.tap();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      } else {
        const more = page.locator(".more button");
        await more.focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(".more a").first()).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".more a").first()).toBeHidden();
      }
      if (!normal)
        expect(await page.evaluate(() => window.animations)).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
      console.log(width, reducedMotion, "passed");
      await page.close();
    }
  }
} finally {
  await browser.close();
}

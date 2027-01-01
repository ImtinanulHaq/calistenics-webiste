import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { createInterface } from "node:readline";
const reader = createInterface({ input: process.stdin });
const lines = reader[Symbol.asyncIterator]();
const { port, password } = JSON.parse((await lines.next()).value);
const origin = "http://127.0.0.1:" + port;
const browser = await chromium.launch({ channel: "chromium" });
try {
  for (const [index, width] of [1366, 375].entries()) {
    const ctx = await browser.newContext({
      baseURL: origin,
      viewport: { width, height: 840 },
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 120));
    });
    page.on("response", (r) => {
      if (r.status() >= 400)
        console.log("HTTP", r.status(), new URL(r.url()).pathname);
    });
    const button = (name, root = page) =>
      root.getByRole("button", { name, exact: true });
    const click = async (name, root) => button(name, root).click();
    const summary = async (name) =>
      page.locator("summary").filter({ hasText: name }).first().click();
    const check = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
    const nav = async (name) => {
      await check();
      console.log(width, name);
      if (!(await button(name).first().isVisible())) await click("More");
      await click(name);
    };
    async function checkPlot(chart) {
      const svg = chart.locator("svg");
      await svg.scrollIntoViewIfNeeded();
      await expect(svg).toHaveCSS("transform", "none");
      await expect
        .poll(() =>
          svg.evaluate((el) => {
            const card = el.closest(".chart");
            const plot = el.getBoundingClientRect();
            const bounds = card.getBoundingClientRect();
            const above = card.querySelector("output").getBoundingClientRect();
            const below = card
              .querySelector(".plotDates")
              .getBoundingClientRect();
            return (
              plot.width > 0 &&
              plot.left >= bounds.left &&
              plot.right <= bounds.right &&
              above.bottom <= plot.top &&
              plot.bottom <= below.top &&
              Math.abs(plot.width - el.viewBox.baseVal.width) < 1
            );
          }),
        )
        .toBe(true);
      const slider = chart.getByRole("slider");
      const width = (await svg.boundingBox()).width;
      await svg.hover({ position: { x: 1, y: 70 } });
      await expect(slider).toHaveValue("0");
      await expect(chart.locator("output")).toContainText("First observation");
      await svg.hover({ position: { x: width - 2, y: 70 } });
      await expect(slider).toHaveValue(await slider.getAttribute("max"));
      await expect(chart.locator("output")).toContainText("Prior");
      await slider.press("Home");
      await expect(chart.locator("output")).toContainText("First observation");
    }
    const level = index ? "Advanced" : "Intermediate";
    try {
      await page.goto("/performance-hub/sign-in/");
      await page
        .locator("input[name=email]")
        .fill("athlete" + index + "@local.test");
      await page.locator("input[name=password]").fill(password);
      await click("Sign in");
      await page.locator("input[name=code]").waitFor();
      console.log("otp");
      await page.locator("input[name=code]").fill((await lines.next()).value);
      await click("Verify code");
      await expect(page.locator(".hub")).toContainText(level + " Active");
      await nav("Programs");
      const tiles = page
        .locator(".libraryTile")
        .filter({ hasText: "Synthetic guide" });
      await expect(tiles).toHaveCount(3);
      await expect(tiles.locator(".contentPlaceholder")).toHaveCount(1);
      await expect(tiles.locator("img")).toHaveCount(2);
      await tiles.locator("img").last().scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          tiles
            .locator("img")
            .last()
            .evaluate((el) => el.naturalWidth),
        )
        .toBeGreaterThan(0);
      if (index) {
        for (const size of [320, 768, width]) {
          await page.setViewportSize({ width: size, height: 840 });
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(size + 1);
        }
      }
      expect(
        await tiles.evaluateAll(
          (els) => new Set(els.map((e) => e.offsetHeight)).size,
        ),
      ).toBe(1);
      await click("Guide", tiles.filter({ hasText: "Synthetic guide 1" }));
      await summary("Weekly schedule");
      await summary("Technique, requirements");
      await expect(page.locator(".hub")).toContainText(
        "Finish each movement with control",
      );
      await nav("Workout");
      await click("Start workout");
      const editor = page.locator(".hubEditor");
      for (const box of await editor
        .getByRole("checkbox", { name: "Completed" })
        .all())
        await box.check();
      await click("Save record");
      await expect(button("Update workout")).toBeVisible();
      await nav("Skills");
      const skill = page
        .locator(".myTiles article")
        .filter({ hasText: "Planche" });
      await click("Log practice", skill);
      await editor.getByLabel("Best hold").fill("12");
      await click("Save record");
      await expect(editor).toHaveCount(0);
      await nav("Analytics");
      await summary("More dates");
      await click("365d");
      await summary("Compare with preceding");
      await expect(page.locator(".deltaTable")).toContainText(
        "Sessions per week",
      );
      await summary("Exercise frequency");
      await expect(page.locator(".rank").first()).toContainText("sessions");
      await summary("Workout consistency");
      await expect(page.locator(".heat button")).toHaveCount(365);
      await checkPlot(
        page.locator(".chart").filter({ hasText: "Weekly · sessions" }).first(),
      );
      await summary("Skill progress and comparison");
      await page.getByLabel("Tracked skill").selectOption({ label: "Planche" });
      await page
        .getByLabel("Compare another")
        .selectOption({ label: "Muscle-up" });
      for (const bucket of ["day", "week", "month"]) {
        await page.getByLabel("Group observations").selectOption(bucket);
        await expect(
          page
            .locator(".chart output")
            .filter({ hasText: "best hold" })
            .first(),
        ).toBeVisible();
        await expect(
          page
            .locator(".chart output")
            .filter({ hasText: "best reps" })
            .first(),
        ).toBeVisible();
      }
      for (const metric of ["best hold", "best reps"]) {
        await checkPlot(
          page
            .locator(".chart")
            .filter({ has: page.locator("output").filter({ hasText: metric }) })
            .first(),
        );
      }
      await check();
      await click("90d");
      await expect(page.locator(".heat button")).toHaveCount(90);
      await nav("Body");
      await expect(page.locator(".chart output").first()).toBeVisible();
      await checkPlot(page.locator(".chart").first());
      await nav("Nutrition");
      await click("30d");
      await expect(page.locator(".hub")).toContainText("Breakfast");
      await nav("Recommendations");
      await expect(page.locator(".hub")).toContainText("Based on your journal");
      await click("AI Coach");
      await page
        .getByLabel("Ask AI Coach")
        .fill("What is my current training level?");
      await click("Send");
      await expect(
        page.getByText("Recorded level is " + level + "."),
      ).toBeVisible();
      await click("Close chat");
      await nav("Settings");
      await click("Light");
      await expect(page.locator(".workspace")).toHaveAttribute(
        "data-theme",
        "Light",
      );
      const grip = page.getByRole("separator", { name: "Sidebar width" });
      if (!index) {
        const box = await grip.boundingBox();
        await page.mouse.move(box.x + 4, box.y + 120);
        await page.mouse.down();
        await page.mouse.move(box.x + 55, box.y + 120, { steps: 6 });
        await page.mouse.up();
        await expect(grip).toHaveAttribute("aria-valuenow", /^29/);
        await grip.press("End");
        await page.reload();
        await expect(grip).toHaveAttribute("aria-valuenow", "336");
        await grip.dblclick();
        await expect(grip).toHaveAttribute("aria-valuenow", "240");
      } else await expect(grip).toBeHidden();
      const toggle = page.getByRole("switch", {
        name: "Email workout reminders",
      });
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await expect(
        page.getByLabel("Reminder time", { exact: true }),
      ).toHaveValue("23:00");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await page.getByLabel("Reminder time", { exact: true }).fill("23:30");
      await click("Save reminder preferences");
      await expect(page.locator(".reminderSettings")).toContainText(
        "enabled at 23:30",
      );
      console.log("remind " + index);
      expect((await lines.next()).value).toBe("sent");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      for (const [name, match] of [
        ["Programs", level + " Active"],
        ["Skills", "Planche"],
      ]) {
        await nav(name);
        const tile = page
          .locator(".myTiles article")
          .filter({ hasText: match });
        await tile.getByRole("button", { name: /View details/ }).click();
        await summary("Rest schedule");
        await page.getByLabel("Apply change").selectOption("weekly");
        await click("Set rest");
        await expect(page.getByText(/Schedule saved/)).toBeVisible();
      }
      await click("Sign out");
      await expect(page.locator("input[name=email]")).toBeVisible();
      await page.goBack();
      await expect(page.locator(".hub")).toHaveCount(0);
      expect(errors).toEqual([]);
      console.log(width, "PASS");
    } catch (e) {
      console.log(
        (await page.locator("body").innerText()).slice(0, 650),
        errors,
      );
      throw e;
    } finally {
      await ctx.close();
    }
  }
} finally {
  reader.close();
  await browser.close();
}

import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const { port, session } = JSON.parse(readFileSync(0, "utf8"));
const origin = "http://127.0.0.1:" + port;
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-gpu"],
});
try {
  const ctx = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
  });
  await ctx.addCookies([
    { name: "sessionid", value: session, url: origin, httpOnly: true },
  ]);
  const edit = await ctx.newPage(),
    view = await browser.newPage({ baseURL: origin });
  const errors = [];
  for (const p of [view, edit])
    p.on("pageerror", (e) => errors.push(e.message));
  const button = (p, name) => p.getByRole("button", { name, exact: true });
  const dialog = edit.getByRole("dialog");
  const choose = async (section) =>
    button(edit.locator("aside"), section).click();
  async function save() {
    await button(dialog, "Save").click();
    try {
      await expect(dialog).toHaveCount(0, { timeout: 12000 });
    } catch (e) {
      console.log(await dialog.locator("[role=alert]").allTextContents());
      throw e;
    }
  }
  async function attach(label, video = false) {
    const field = dialog.locator("fieldset").filter({ hasText: label });
    const file = video
      ? {
          name: "sample.mp4",
          mimeType: "video/mp4",
          buffer: execFileSync("ffmpeg", [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=640x360:d=2",
            "-c:v",
            "libx264",
            "-movflags",
            "frag_keyframe+empty_moov",
            "-f",
            "mp4",
            "pipe:1",
          ]),
        }
      : "backend/seed_assets/9.jpg";
    await field.locator("[type=file]").setInputFiles(file);
    if (!video) {
      await field.getByLabel("Display mode").selectOption("cover");
      await field.locator("[type=range]").first().fill("1.3");
    }
    await field
      .getByLabel("Media description")
      .fill(video ? "Training loop" : "Training photo");
    await field.locator("[type=checkbox]").check();
    await button(field, "Upload and attach").click();
    await expect(field).toContainText("Attached.", { timeout: 20000 });
  }
  await edit.goto("/admin");
  await choose("Homepage");
  const hero = () =>
    button(
      edit.locator(".adminRow").filter({ hasText: /built by bodyweight/i }),
      "Edit",
    ).click();
  await hero();
  await attach("Upload image");
  await save();
  await view.addInitScript(() => {
    window.lab = { cls: 0 };
    for (const type of ["largest-contentful-paint", "layout-shift"])
      new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          if (type === "layout-shift") {
            if (!e.hadRecentInput) window.lab.cls += e.value;
          } else window.lab.lcp = e.startTime;
      }).observe({ type, buffered: true });
  });
  async function measure(video, width) {
    await view.setViewportSize({ width, height: 844 });
    await view.goto("/");
    await view.waitForSelector(".heroImage img");
    if (video)
      await view.waitForSelector(".heroImage video.playing", {
        timeout: 10000,
      });
    await view.waitForTimeout(500);
    console.log(
      "Hero",
      video ? "loop" : "image",
      width,
      await view.evaluate(() => ({
        ...window.lab,
        videoBytes: performance
          .getEntriesByType("resource")
          .filter((r) => r.name.includes(".mp4"))
          .reduce((s, r) => s + r.transferSize, 0),
        imageBytes: performance
          .getEntriesByType("resource")
          .filter((r) => r.name.includes(".webp"))
          .reduce((s, r) => s + r.transferSize, 0),
      })),
    );
  }
  for (const w of [390, 1440]) await measure(false, w);
  await expect(view.locator(".heroImage img")).toHaveAttribute(
    "alt",
    "Training photo",
  );
  await hero();
  await dialog.getByLabel("Media type").selectOption("video");
  await attach("Upload homepage video", true);
  await expect(dialog.locator("video")).toHaveCount(1);
  await save();
  for (const w of [390, 1440]) await measure(true, w);
  const clip = view.locator(".heroImage video");
  expect(
    await clip.evaluate(
      (v) => v.muted && v.loop && v.playsInline && !v.controls && !v.paused,
    ),
  ).toBeTruthy();
  const blocked = await browser.newPage({ baseURL: origin });
  await blocked.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException("Blocked", "NotAllowedError"));
  });
  await blocked.goto("/");
  await expect(blocked.locator(".heroImage video")).toHaveAttribute(
    "src",
    /mp4$/,
  );
  await expect(blocked.locator(".heroImage img")).toBeVisible();
  expect(
    await blocked.locator(".heroImage video").evaluate((v) => v.paused),
  ).toBe(true);
  await blocked.close();
  const slow = await browser.newPage({ baseURL: origin });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await slow.route("**/*.mp4", async (route) => {
    await gate;
    await route.continue();
  });
  await slow.goto("/", { waitUntil: "domcontentloaded" });
  await expect(slow.locator(".heroImage img")).toBeVisible();
  await expect(slow.locator(".heroImage video")).toHaveAttribute("src", /mp4$/);
  await slow.waitForTimeout(500);
  release();
  await expect(slow.locator(".heroImage video")).toHaveClass(/playing/);
  await slow.close();
  await view.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => clip.evaluate((v) => v.paused)).toBe(true);
  await view.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => clip.evaluate((v) => v.paused)).toBe(false);
  await button(view, "Pause background video").click();
  await expect.poll(() => clip.evaluate((v) => v.paused)).toBe(true);
  await button(view, "Resume background video").click();
  await expect.poll(() => clip.evaluate((v) => v.paused)).toBe(false);
  await view.evaluate(() => window.scrollTo(0, 2000));
  await expect.poll(() => clip.evaluate((v) => v.paused)).toBe(true);
  await view.emulateMedia({ reducedMotion: "reduce" });
  await view.goto("/");
  await expect(clip).toBeAttached();
  await view.waitForTimeout(400);
  expect(await clip.getAttribute("src")).toBeNull();
  await view.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => clip.evaluate((v) => v.paused)).toBe(false);
  await hero();
  await button(dialog, "Later").first().click();
  await save();
  await view.goto("/");
  await expect(view.locator(".heroImage img")).toHaveAttribute(
    "alt",
    "Training photo",
  );
  await button(view, "Next image").click();
  await expect(clip).toHaveClass(/playing/);
  await hero();
  await button(dialog, "Remove video").click();
  await save();
  await view.goto("/");
  await expect(view.locator(".heroImage img")).toHaveAttribute(
    "alt",
    "Training photo",
  );
  await expect(clip).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "Image, video, preview, pause, resume, viewport, motion preference, ordering and removal passed",
  );
} finally {
  await browser.close();
}

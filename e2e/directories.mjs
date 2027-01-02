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
  const input = (k) => dialog.locator("[name=" + k + "]");
  const fill = (k, v) => input(k).fill(v);
  const choose = async (section) =>
    button(edit.locator("aside"), section).click();
  async function add(section, name) {
    await choose(section);
    await button(edit, "New").click();
    await fill("title", name);
    await input("published").check();
  }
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
            "color=blue:s=180x320:d=1",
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
    await field.getByLabel("Media description").fill("Training photo");
    await field.locator("[type=checkbox]").check();
    await button(field, "Upload and attach").click();
    await expect(field).toContainText("Attached.", { timeout: 20000 });
  }
  async function check(route, text) {
    const r = await view.goto(route, { waitUntil: "domcontentloaded" });
    expect(r.status()).toBe(200);
    await expect(view.locator("main")).toContainText(text);
    console.log("Verified", route);
  }
  await edit.goto("/admin");
  await choose("Brand settings");
  await edit.getByLabel("Search records").fill("whatsapp");
  await button(
    edit.locator(".adminRow").filter({ hasText: /whatsapp/i }),
    "Edit",
  ).click();
  await fill("body", "+923000000000");
  await save();
  await edit.getByLabel("Search records").fill("");
  await add("Community members", "Community sample");
  await input("category").selectOption("Beginner");
  await attach("Upload image");
  await save();
  await check("/community", "Community sample");
  await expect(view.locator('main a[href*="wa.me"]')).toHaveAttribute(
    "href",
    "https://wa.me/923000000000",
  );
  await expect(view.locator(".memberCount strong")).toHaveText("1");
  await add("Athletes", "Athlete sample");
  await input("category").selectOption("Advanced");
  await fill("body", "Short introduction");
  await fill("details", "Long biography");
  await button(dialog, "Planche").click();
  await dialog.getByLabel("Change image").selectOption({ index: 1 });
  await save();
  await check("/athletes", "Athlete sample");
  await check("/athletes/athlete-sample", "Long biography");
  await expect(view.locator(".skillTags")).toContainText("Planche");
  await add("Shop", "Travel bars");
  await input("available").check();
  await input("show_price").check();
  await fill("price", "1500");
  await attach("Upload image");
  await attach("Upload another");
  await save();
  await check("/shop/travel-bars", "PKR 1500");
  await expect(view.locator("main")).toContainText("Advance payment required");
  await expect(view.locator('main a[href*="wa.me"]')).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/923000000000\?/,
  );
  await expect(view.locator(".feature img")).toHaveCount(2);
  expect(
    new URL(
      await view.locator('main a[href*="wa.me"]').getAttribute("href"),
    ).searchParams.get("text"),
  ).toContain("Travel bars");
  await choose("Programs");
  await button(
    edit.locator(".adminRow").filter({ hasText: "Beginner" }),
    "Edit",
  ).click();
  const pdf = await view.pdf();
  await input("document").setInputFiles({
    name: "program.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await save();
  await check("/programs/beginner", "Download program PDF");
  const response = await view.request.get("/api/v1/programs/beginner/pdf/");
  expect((await response.body()).equals(pdf)).toBeTruthy();
  await add("Events", "Outdoor challenge");
  await fill("starts", "2035-01-01T12:00");
  await fill("capacity", "22");
  await attach("Upload image");
  await save();
  await check("/events", "Outdoor challenge");
  await expect(view.locator(".events .thumb img")).toHaveCount(1);
  await add("Locations", "Test park");
  await fill("body", "Faisalabad");
  await fill("link", "https://maps.app.goo.gl/example");
  await attach("Upload image");
  await save();
  await check("/locations", "Test park");
  await expect(view.locator('main a[href*="maps.app.goo.gl"]')).toHaveCount(1);
  await add("Reels & videos", "Uploaded clip");
  await dialog.getByLabel("Video source").selectOption("upload");
  await attach("MP4 or WebM", true);
  await attach("Upload custom cover");
  await save();
  await check("/reels", "Uploaded clip");
  await button(view, "Play Uploaded clip").click();
  await expect(view.locator("main video")).toHaveCount(1);
  for (const [name, url] of [
    ["Youtube clip", "https://youtu.be/abcdefghijk"],
    ["Instagram clip", "https://www.instagram.com/reel/example/"],
  ]) {
    await add("Reels & videos", name);
    await dialog.locator("input[type=url]").fill(url);
    await save();
  }
  await check("/reels", "Instagram clip");
  await expect(view.locator('main a[href*="youtube.com"]')).toHaveCount(1);
  await expect(view.locator('main a[href*="instagram.com"]')).toHaveCount(1);
  for (const width of [320, 390, 768, 1440]) {
    await view.setViewportSize({ width, height: 850 });
    for (const path of [
      "/",
      "/community",
      "/shop",
      "/shop/travel-bars",
      "/events",
      "/skills/planche",
      "/athletes",
      "/athletes/athlete-sample",
      "/contact",
      "/faq",
      "/calisthenics",
      "/reels",
      "/locations",
      "/programs/beginner",
      "/account",
    ]) {
      await view.goto(path, { waitUntil: "domcontentloaded" });
      await view.locator("main h1").first().waitFor();
      await button(view, width === 768 ? "Light theme" : "Dark theme").click();
      const diff = await view.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      if (diff > 1) throw Error(path + " at " + width + " overflow " + diff);
      await expect(
        view.locator(
          'header a[href="/account"],header a[href="/login"],a[href="/join"],a[href="/gallery"]',
        ),
      ).toHaveCount(0);
    }
    console.log("Responsive", width);
  }
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}

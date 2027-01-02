import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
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
  edit.on("dialog", (d) => d.accept());
  await edit.goto("/admin");
  const open = async (section, text) => {
    await choose(section);
    await edit.getByLabel("Search records").fill(text);
    await button(
      edit.locator(".adminRow").filter({ hasText: text }),
      "Edit",
    ).click();
  };
  const about = () => open("Homepage", "Rooted in Faisalabad");
  const media = () => open("Media library", "Edge portrait");
  const file = dialog
    .locator('.mediaEdit input[type=file][accept^="image"]')
    .first();
  async function select(w, h) {
    const data = await edit.evaluate(
      ([w, h]) => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#152535";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#fff";
        ctx.fillRect(w * 0.91, 0, w * 0.09, h);
        return canvas.toDataURL().split(",")[1];
      },
      [w, h],
    );
    await file.setInputFiles({
      name: "edge.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
    await expect(
      dialog.locator(".mediaEdit .sourceFrame").locator(".."),
    ).toContainText(w + " × " + h);
  }
  const fit = dialog.getByLabel("Display mode");
  const result = dialog.locator(".resultFrame img").first();
  async function check(mode, scale = "none") {
    await view.goto("/");
    const image = view.locator(".about .storyPhoto img");
    await view.locator(".about").scrollIntoViewIfNeeded();
    await expect(image).toHaveCSS("object-fit", mode);
    await expect(image).toHaveCSS("scale", scale);
    await expect
      .poll(() => image.evaluate((img) => img.naturalWidth))
      .toBeGreaterThan(0);
    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
      [820, 1024],
      [390, 844],
      [320, 650],
    ]) {
      await view.setViewportSize({ width, height });
      const box = await image.evaluate((img) => {
        const frame = img.closest(".storyPhoto");
        return [
          frame.clientWidth / frame.clientHeight,
          img.clientWidth - frame.clientWidth,
          img.clientHeight - frame.clientHeight,
          document.documentElement.scrollWidth - innerWidth,
        ];
      });
      expect(box.slice(1)).toEqual([0, 0, 0]);
      if (width === 1440 || width === 390)
        expect(box[0]).toBeCloseTo(width === 1440 ? 1.446 : 1.35, 2);
    }
  }
  await check("contain");
  await about();
  await expect(dialog.locator(".imageGuide").first()).toContainText("About Us");
  await select(3200, 3000);
  await button(dialog, "Use smaller copy").click();
  await expect(
    dialog.locator(".mediaEdit .sourceFrame").locator(".."),
  ).toContainText("2000 × 1875");
  await button(dialog, "Cancel selection").click();
  await select(1083, 1083);
  await dialog.getByText("Storage only accepts WebP?").click();
  await button(dialog, "Use WebP copy").click();
  await expect(dialog).toContainText("Full-frame copy selected");
  await expect(result).toHaveCSS("object-fit", "contain");
  await select(800, 1000);
  await fit.selectOption("cover");
  await expect(dialog.locator(".cropWarning")).toContainText("edges");
  await dialog.getByLabel(/^Zoom/).fill("1.5");
  const source = dialog.locator(".mediaEdit .sourceFrame img");
  const box = await source.boundingBox();
  await source.click({
    position: { x: box.width * 0.97, y: box.height * 0.5 },
  });
  await expect(result).toHaveCSS("scale", "1.5");
  await expect(result).toHaveCSS("object-position", /^9\d% /);
  await button(dialog, "Reset crop").click();
  await expect(result).toHaveCSS("object-fit", "contain");
  await edit.setViewportSize({ width: 375, height: 810 });
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(2);
  await edit.setViewportSize({ width: 1440, height: 900 });
  const field = dialog.locator("fieldset").filter({ hasText: "Upload image" });
  await field.getByLabel("Media description").fill("Edge portrait");
  await field.locator("[type=checkbox]").check();
  await button(field, "Upload and attach").click();
  await expect(field).toContainText("Attached.");
  await save();
  await check("contain");
  await media();
  await expect(dialog.getByLabel("Preview placement")).toHaveValue("about");
  const placement = dialog.getByLabel("Preview placement");
  for (const [key, ratios] of Object.entries({
    hero: [0.65 / 0.49, 390 / (844 * 0.82)],
    story: [1.446, 1.35],
    program: [1.42, 1, 0.8, 16 / 9],
    skill: [1.42, 1.5, 0.8, 16 / 9],
    product: [1.42, 1.5, 0.8],
    movement: [1.42, 1.5, 16 / 9],
    athlete: [1, 0.8],
    community: [1],
    reel: [1.6],
    card: [1.42, 1, 0.8],
    logo: [1],
    tile: [1.42, 1],
    page: [720 / (1440 * 0.28), 1.35],
    about: [1.446, 1.35],
  })) {
    await placement.selectOption(key);
    const previews = dialog.locator(".resultFrame");
    await expect(previews).toHaveCount(ratios.length);
    for (const [i, r] of ratios.entries()) {
      const rect = await previews.nth(i).boundingBox();
      expect(rect.width / rect.height, key).toBeCloseTo(r, 2);
    }
  }
  await fit.selectOption("cover");
  await dialog.getByLabel(/^Zoom/).fill("1.5");
  await dialog.getByLabel(/^Horizontal/).fill("99");
  await save();
  await check("cover", "1.5");
  await expect(view.locator(".about .storyPhoto img")).toHaveCSS(
    "object-position",
    "99% 50%",
  );
  await media();
  await expect(dialog.getByLabel(/^Zoom/)).toHaveValue("1.5");
  await select(1600, 900);
  await dialog.locator("[name=permission]").check();
  await save();
  await check("contain");
  await media();
  await expect(
    dialog.locator(".mediaEdit .sourceFrame").locator(".."),
  ).toContainText("1600 × 900");
  await button(dialog, "Cancel").click();
  await about();
  await dialog.getByLabel("Change image").selectOption("");
  await save();
  await view.reload();
  await expect(view.locator(".about")).toBeVisible();
  await expect(view.locator(".about .storyPhoto img")).toHaveCount(0);
  await media();
  await expect(dialog.locator(".mediaEdit .sourceFrame img")).toBeVisible();
  expect(errors).toEqual([]);
  console.log(
    "Framing, focal point, reset, resize, saved edit, replacement, detachment and five viewport checks passed",
  );
} finally {
  await browser.close();
}

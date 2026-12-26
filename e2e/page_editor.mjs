import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
const { port, session, pages } = JSON.parse(readFileSync(0, "utf8"));
const origin = "http://127.0.0.1:" + port;
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--blink-settings=imagesEnabled=false", "--disable-gpu"],
});
try {
  const ctx = await browser.newContext({
    baseURL: origin,
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 760 },
  });
  await ctx.addCookies([
    { name: "sessionid", value: session, url: origin, httpOnly: true },
  ]);
  const editor = await ctx.newPage();
  const view = await ctx.newPage();
  editor.setDefaultTimeout(30000);
  await editor.goto("/admin");
  const choose = async (section) =>
    editor
      .locator("aside")
      .getByRole("button", { name: section, exact: true })
      .click();
  const search = async (value) =>
    editor.getByLabel("Search records").fill(value);
  const dialog = editor.getByRole("dialog");
  async function save(slug) {
    console.log("Saving", slug);
    await dialog.locator("[name=title]").fill("Updated " + slug);
    await dialog.locator("[name=body]").fill("Introduction for " + slug);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
  }
  async function check(url, slug) {
    const res = await view.goto(url, { waitUntil: "domcontentloaded" });
    expect(res.status()).toBe(slug === "404" ? 404 : 200);
    await expect(view.locator("main h1").first()).toHaveText(
      slug === "Homepage" ? /Updated\s*Homepage\./i : "Updated " + slug,
    );
    await expect(view.locator("main")).toContainText(
      "Introduction for " + slug,
    );
    console.log("Saved and rendered", url);
  }
  await choose("Pages");
  await editor.getByRole("button", { name: "New", exact: true }).click();
  await dialog.locator("[name=slug]").fill("api");
  await dialog.locator("[name=title]").fill("Updated new-page");
  await dialog.locator("[name=body]").fill("Introduction for new-page");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("reserved");
  await expect(dialog.locator("[name=title]")).toHaveValue("Updated new-page");
  await expect(dialog.locator("[name=body]")).toHaveValue(
    "Introduction for new-page",
  );
  await dialog.locator("[name=slug]").fill("new-page");
  await dialog.locator("[name=published]").check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 20000 });
  await check("/new-page", "new-page");
  for (const [section, term, url] of [
    ["Homepage", "Built by bodyweight", "/"],
    ["Skills", "Planche", "/skills/planche"],
    ["Programs", "Beginner", "/programs/beginner"],
    ["Shop", "Parallettes", "/shop/parallettes"],
  ]) {
    await choose(section);
    await search(term);
    const row = editor.locator(".adminRow").filter({ hasText: term }).first();
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await save(section);
    await check(url, section);
  }
  await choose("Pages");
  for (const slug of pages) {
    await search(slug);
    const row = editor
      .locator(".adminRow")
      .filter({ has: editor.getByText("/" + slug + " ↗", { exact: true }) });
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await save(slug);
    await check("/" + slug, slug);
  }
} finally {
  await browser.close();
}

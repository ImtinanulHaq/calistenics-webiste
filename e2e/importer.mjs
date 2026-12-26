import {
  chromium,
  expect as assertion,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
const { port, session } = JSON.parse(readFileSync(0, "utf8"));
const origin = "http://127.0.0.1:" + port;
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-gpu"],
});
const expect = assertion.configure({ timeout: 20000 });
try {
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 1280, height: 850 },
  });
  await page
    .context()
    .addCookies([
      { name: "sessionid", value: session, url: origin, httpOnly: true },
    ]);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto("/admin");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Add Data Using Code").click();
  const download = page.waitForEvent("download");
  await button("Download JSON Template").click();
  const schema = JSON.parse(
    readFileSync(await (await download).path(), "utf8"),
  );
  expect(schema.properties.section.const).toBe("faq");
  const text = page.getByLabel("Paste JSON");
  await text.fill("{");
  await button("Validate and preview").click();
  await expect(page.getByRole("alert")).toContainText("Invalid JSON");
  const first = {
    slug: "faq-import-test",
    title: "Test question",
    body: "New answer",
    published: true,
  };
  const payload = {
    ...schema.examples[0],
    records: [first, { slug: "draft-import", title: "Unfinished" }, first],
  };
  await page.getByLabel("Choose JSON file").setInputFiles({
    name: "test.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(payload)),
  });
  await button("Validate and preview").click();
  const card = (i) =>
    page.getByRole("article", { name: "Record " + i, exact: true });
  await expect(card(2)).toContainText("Add body");
  await expect(card(3)).toContainText("Repeated slug");
  await card(3).getByText("Skip record").click();
  await card(2).getByText("Edit", { exact: true }).click();
  await page.getByRole("dialog").getByLabel(/^body/i).fill("Draft answer");
  await button("Save and validate").click();
  await expect(button("Confirm import (2)")).toBeEnabled();
  await card(1).getByText("Approve", { exact: true }).click();
  await expect(button("Confirm import (2)")).toBeDisabled();
  await card(2).getByText("Approve", { exact: true }).click();
  await expect(button("Confirm import (2)")).toBeEnabled();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      )
      .toBeLessThan(2);
  }
  await button("Confirm import (2)").click();
  await expect(page.getByText("Import complete")).toBeVisible();
  const reader = await browser.newPage({ baseURL: origin });
  await reader.goto("/faq");
  await expect(reader.locator("main")).toContainText("Test question");
  await expect(reader.locator("main")).not.toContainText("Unfinished");
  await button("Start another import").click();
  await text.fill(
    JSON.stringify({
      ...payload,
      records: [{ ...first, body: "Updated answer" }],
    }),
  );
  await button("Validate and preview").click();
  await expect(card(1)).toContainText("Slug already exists");
  await card(1).getByLabel("Matching slug").selectOption("update");
  await expect(card(1)).toContainText("Previous · New answer");
  await button("Confirm import (1)").click();
  await expect(page.getByText("Import complete")).toBeVisible();
  await button("Import History").click();
  await button("Roll back batch").first().click();
  await expect(page.getByText("Batch reversed.")).toBeVisible();
  const result = await reader.request.get(
    "/api/v1/content/faq/faq-import-test/",
  );
  expect((await result.json()).body).toBe("New answer");
  await button("New import").click();
  await page.getByLabel("Import into").selectOption("athletes");
  const uploads = [];
  page.on("request", (request) => {
    if (
      request.url().includes("/imports/photo/") ||
      (request.method() === "POST" && request.url().includes("/admin/media/"))
    )
      uploads.push(request.url());
  });
  const person = {
    title: "Sparse athlete",
    slug: "sparse-athlete",
    published: true,
  };
  const photos = await (await page.request.get("/api/v1/admin/media/")).json();
  const photo = photos.find(
    (p) => p.status === "ready" && !p.hidden && p.file?.endsWith(".webp"),
  );
  const athletes = {
    ...payload,
    section: "athletes",
    records: [
      person,
      {
        title: "Full athlete",
        slug: "full-athlete",
        published: true,
        category: "Advanced",
        image: photo.id,
        body: "Practice intro",
        details: "About this athlete",
        steps: ["Planche", "Handstand"],
        instagram: "https://www.instagram.com/test/",
        facebook: "https://www.facebook.com/test/",
        whatsapp: "+923000000000",
      },
    ],
  };
  await text.fill(JSON.stringify(athletes));
  await button("Validate and preview").click();
  await expect(
    card(1).getByRole("img", { name: "Default profile avatar" }),
  ).toBeVisible();
  await expect(card(1).locator(".importMissing")).toContainText("Introduction");
  await expect(
    card(2).getByRole("img", { name: "Record preview" }),
  ).toBeVisible();
  for (const val of [
    "Practice intro",
    "About this athlete",
    "Planche",
    "Handstand",
    "Advanced",
    "https://www.instagram.com/test/",
    "https://www.facebook.com/test/",
    "+923000000000",
  ]) {
    await expect(card(2).locator("dl")).toContainText(val);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    )
    .toBeLessThan(2);
  await page.setViewportSize({ width: 1280, height: 850 });
  await button("Confirm import (2)").click();
  await expect(page.getByText("Import complete")).toBeVisible();
  expect(uploads).toEqual([]);
  expect(
    (await (await page.request.get("/api/v1/admin/media/")).json()).length,
  ).toBe(photos.length);
  await reader.goto("/athletes/sparse-athlete");
  await expect(reader.locator("main .contentPlaceholder")).toBeVisible();
  await reader.goto("/athletes");
  const tile = reader.locator('a[href="/athletes/sparse-athlete"]');
  await expect(
    tile.getByRole("img", { name: "Default profile avatar" }),
  ).toBeVisible();
  await expect(
    reader.locator('a[href="/athletes/full-athlete"] img'),
  ).toBeVisible();
  await button("Athletes").click();
  const listing = page.locator(".adminRow").filter({ hasText: person.title });
  await expect(listing.locator(".contentPlaceholder")).toBeVisible();
  await listing.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const upload = dialog.locator("fieldset").filter({ hasText: "Upload image" });
  await upload
    .locator("input[type=file]")
    .setInputFiles("backend/seed_assets/9.jpg");
  await upload.getByLabel("Media description").fill("Replacement portrait");
  await upload.locator("input[type=checkbox]").check();
  await upload.getByRole("button", { name: "Upload and attach" }).click();
  await expect(upload).toContainText("Attached.");

  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(listing.locator("img")).toBeVisible();
  await reader.reload();
  await expect(tile.getByAltText("Replacement portrait")).toBeVisible();
  await expect(tile.locator(".contentPlaceholder")).toHaveCount(0);
  console.log(
    "Sparse and full athlete previews, no placeholder media writes, public cards, real photo replacement passed.",
  );
  const externalImages = [];
  reader.on("request", (req) => {
    if (req.resourceType() === "image" && !req.url().startsWith(origin))
      externalImages.push(req.url());
  });
  await button("Add Data Using Code").click();
  for (const [section, additional] of [
    ["shop", { price: 0, available: false, show_price: true }],
    ["events", { starts: "2035-01-01T12:00:00+05:00", capacity: 10 }],
    ["reels", { link: "https://www.youtube.com/watch?v=M7lc1UVf-VE" }],
  ]) {
    await page.getByLabel("Import into").selectOption(section);
    const title = "Placeholder " + section;
    await text.fill(
      JSON.stringify({
        ...payload,
        section,
        records: [
          {
            title,
            slug: "placeholder-" + section,
            published: true,
            ...additional,
          },
        ],
      }),
    );
    await button("Validate and preview").click();
    await expect(card(1).locator(".contentPlaceholder")).toHaveAttribute(
      "data-kind",
      section,
    );
    await button("Confirm import (1)").click();
    await expect(page.getByText("Import complete")).toBeVisible();
    await reader.goto("/" + section);
    const item = reader
      .locator(section === "reels" ? ".film" : ".tile")
      .filter({ hasText: title });
    await expect(item.locator(".contentPlaceholder")).toHaveAttribute(
      "data-kind",
      section,
    );
    await button("Start another import").click();
  }
  expect(externalImages).toEqual([]);
  expect(errors).toEqual([]);
  console.log(
    "Template, invalid paste, upload, field correction, skip, responsive preview, public visibility, conflict review and rollback passed.",
  );
} finally {
  await browser.close();
}

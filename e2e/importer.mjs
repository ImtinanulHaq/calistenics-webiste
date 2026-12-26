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
  expect(errors).toEqual([]);
  console.log(
    "Template, invalid paste, upload, field correction, skip, responsive preview, public visibility, conflict review and rollback passed.",
  );
} finally {
  await browser.close();
}

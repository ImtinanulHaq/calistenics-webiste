// Run against the local Compose production build. Only timing and size data leave the page.
import { chromium } from "../frontend/node_modules/@playwright/test/index.mjs";

const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-gpu"],
});
const routes = [
  "/",
  "/programs",
  "/skills",
  "/community",
  "/athletes",
  "/events",
  "/shop",
  "/reels",
  "/contact",
  "/locations",
  "/faq",
];

function observePaint() {
  const metrics = (window.metrics = { cls: 0, interaction: null });
  for (const type of ["largest-contentful-paint", "layout-shift", "event"]) {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (type === "layout-shift") {
          if (!entry.hadRecentInput) metrics.cls += entry.value;
        } else if (type === "event") {
          if (entry.interactionId)
            metrics.interaction = Math.max(
              metrics.interaction ?? 0,
              entry.duration,
            );
        } else metrics.lcp = entry.startTime;
      }
    }).observe({ type, buffered: true, durationThreshold: 16 });
  }
}

function readPage() {
  const navigation = performance.getEntriesByType("navigation")[0];
  const resources = performance.getEntriesByType("resource");
  const bytes = (pattern) =>
    resources.reduce(
      (sum, entry) => sum + (pattern.test(entry.name) ? entry.transferSize : 0),
      0,
    );
  return {
    ttfb: Math.round(navigation.responseStart),
    fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
    lcp: window.metrics.lcp,
    cls: window.metrics.cls,
    js: bytes(/\.js$/),
    css: bytes(/\.css$/),
    images: bytes(/\/media\//),
    total: navigation.transferSize + bytes(/./),
    api: resources.filter((entry) => entry.name.includes("/api/")).length,
    overflow: document.documentElement.scrollWidth > innerWidth,
  };
}

try {
  for (const width of [390, 1440]) {
    for (const path of routes) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      });
      await page.addInitScript(observePaint);
      for (const warm of [false, true]) {
        const response = await page.goto("http://localhost:8080" + path);
        if (!response.ok())
          throw Error(path + " returned " + response.status());
        await page.waitForSelector("main");
        await page.waitForTimeout(400);
        const metrics = await page.evaluate(readPage);
        await page
          .getByRole("button", { name: warm ? "Light theme" : "Dark theme" })
          .first()
          .click();
        await page.waitForTimeout(130);
        const interaction = await page.evaluate(
          () => window.metrics.interaction,
        );
        console.log(
          JSON.stringify({ width, path, warm, ...metrics, interaction }),
        );
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}

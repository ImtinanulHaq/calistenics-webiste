import { chromium } from "../frontend/node_modules/@playwright/test/index.mjs";
const b = await chromium.launch({
  channel: "chromium",
  args: ["--disable-gpu"],
});
for (const width of [390, 1440])
  for (let i = 0; i < 3; i++) {
    const p = await b.newPage({
      viewport: { width, height: 844 },
      deviceScaleFactor: width === 390 ? 2 : 1,
    });
    const c = await p.context().newCDPSession(p);
    await c.send("Performance.enable");
    await p.addInitScript(() => {
      window.v = { cls: 0, event: null };
      for (const type of ["largest-contentful-paint", "layout-shift", "event"])
        new PerformanceObserver((l) => {
          for (const e of l.getEntries())
            if (type === "layout-shift") {
              if (!e.hadRecentInput) v.cls += e.value;
            } else if (type === "event") {
              if (e.interactionId) v.event = Math.max(v.event || 0, e.duration);
            } else v.lcp = e.startTime;
        }).observe({ type, buffered: true, durationThreshold: 16 });
    });
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto("http://localhost:8080/");
    await p.waitForSelector(".hero h1");
    await p.waitForTimeout(700);
    const data = await p.evaluate(() => {
      const r = performance.getEntriesByType("resource");
      const bytes = (re) =>
        r.reduce((s, e) => s + (re.test(e.name) ? e.transferSize : 0), 0);
      return {
        ...v,
        js: bytes(/\.js$/),
        css: bytes(/\.css$/),
        media: bytes(/media\//),
        fcp: performance.getEntriesByName("first-contentful-paint")[0]
          ?.startTime,
      };
    });
    await p.getByRole("button", { name: "Dark theme" }).first().click();
    await p.waitForTimeout(200);
    const frames = await p.evaluate(
      () =>
        new Promise((resolve) => {
          let gaps = [],
            last;
          function frame(t) {
            if (last) gaps.push(t - last);
            last = t;
            scrollBy(0, 24);
            if (gaps.length < 90) requestAnimationFrame(frame);
            else resolve(gaps.filter((x) => x > 33.5).length);
          }
          requestAnimationFrame(frame);
        }),
    );
    const m = Object.fromEntries(
      (await c.send("Performance.getMetrics")).metrics.map(
        ({ name, value }) => [name, value],
      ),
    );
    console.log(
      JSON.stringify({
        width,
        ...data,
        event: await p.evaluate(() => v.event),
        frames,
        cpu: Math.round(m.TaskDuration * 1000),
        heap: Math.round(m.JSHeapUsedSize / 1048576),
      }),
    );
    await p.close();
  }
await b.close();

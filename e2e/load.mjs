// Closed local workload. No credentials, writes, off-host URLs or redirects.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { cpus } from "node:os";

const origin = "http://127.0.0.1:8080";
const hostCPU = () =>
  cpus()
    .map((c) => c.times)
    .reduce(
      ([total, idle], t) => [
        total + Object.values(t).reduce((a, b) => a + b),
        idle + t.idle,
      ],
      [0, 0],
    );
const available = () =>
  Math.round(
    Number(
      readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/)[1],
    ) / 1024,
  );
const probe = spawn(
  "docker",
  [
    "compose",
    "exec",
    "-T",
    "backend",
    "python",
    "-u",
    "manage.py",
    "shell",
    "-c",
    `
from django.db import connection
from django.conf import settings
import redis,time,json
r=redis.Redis.from_url(settings.REDIS+'1')
for line in __import__('sys').stdin:
    with connection.cursor() as c:
        start=time.perf_counter()
        c.execute("SELECT token FROM core_public_revision")
        latency=(time.perf_counter()-start)*1000
        c.execute("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()")
        count=c.fetchone()[0]
    stats=r.info()
    print(json.dumps([latency,count,stats['used_memory'],stats['keyspace_hits'],stats['keyspace_misses']]))
`,
  ],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const lines = createInterface({ input: probe.stdout })[Symbol.asyncIterator]();
async function sample() {
  probe.stdin.write("sample\n");
  while (true) {
    const { value, done } = await lines.next();
    if (done) throw Error("Monitor exited");
    if (value.startsWith("[")) return JSON.parse(value);
  }
}
const round = (x) => Math.round(x * 100) / 100;
const wait = monitorEventLoopDelay({ resolution: 10 });
wait.enable();
try {
  const home = await (await fetch(origin, { redirect: "error" })).text();
  const media = home.match(/\/media\/[a-f0-9]{32}\.webp/)?.[0];
  if (!media || !home.includes("initial-site"))
    throw Error("Expected seeded local Compose site");
  const routes = [
    "/",
    "/programs",
    "/skills",
    "/skills/planche",
    "/community",
    "/events",
    "/athletes",
    "/shop",
    "/reels",
    "/faq",
    media,
    media,
  ];
  const api = [
    "/api/v1/content/skills/?q=plan&order=title",
    "/api/v1/auth/session/",
    "/api/v1/site-config/",
  ];
  const burst = process.argv.includes("--burst");
  const identity = process.argv.includes("--identity");
  const stages = burst ? [50, 100] : [50, 100, 200, 300, 500, 1000, 2000];
  for (const users of stages) {
    const readings = [await sample()];
    const times = [];
    const cycles = burst ? 1 : users <= 200 ? 3 : users <= 500 ? 2 : 1;
    const period = burst ? 0 : Math.max(3000, users * 22);
    let active = 0,
      peak = 0,
      errors = 0,
      timeouts = 0,
      stop = false,
      minMB = available(),
      done = false;
    const cpu = hostCPU(),
      usage = process.cpuUsage(),
      start = performance.now();
    wait.reset();
    const monitor = (async () => {
      while (!done) {
        await sleep(1000);
        const obs = await sample();
        readings.push(obs);
        minMB = Math.min(minMB, available());
        if (
          minMB < 300 ||
          obs[1] > 75 ||
          obs[0] > 1000 ||
          errors >= 3 ||
          active > 150
        )
          stop = true;
      }
    })();
    const run = async (i) => {
      for (let j = 0; j < cycles; j++) {
        await sleep(
          Math.max(0, start + period * (j + i / users) - performance.now()),
        );
        if (stop) return;
        const n = j * users + i,
          route =
            n % 70 === 0
              ? api[Math.floor(n / 70) % api.length]
              : routes[(i + j * 5) % routes.length];
        const t = performance.now();
        peak = Math.max(peak, ++active);
        try {
          const res = await fetch(origin + route, {
            headers: identity ? { "Accept-Encoding": "identity" } : undefined,
            signal: AbortSignal.timeout(5000),
            redirect: "error",
          });
          const body = await res.arrayBuffer();
          if (
            !res.ok ||
            (identity && res.headers.has("content-encoding")) ||
            !body.byteLength ||
            (!route.startsWith("/media/") &&
              !res.headers.get("cache-control")?.includes("no-store"))
          )
            errors++;
        } catch (e) {
          errors++;
          if (e.name === "TimeoutError") timeouts++;
        } finally {
          active--;
          times.push(performance.now() - t);
        }
      }
    };
    await Promise.all(Array.from({ length: users }, (_, i) => run(i)));
    done = true;
    const elapsed = performance.now() - start,
      end = hostCPU(),
      cost = process.cpuUsage(usage);
    await monitor;
    times.sort((a, b) => a - b);
    const count = times.length,
      p = (q) => round(times[Math.ceil(count * q) - 1]);
    const max = (k) => Math.max(...readings.map((o) => o[k])),
      delta = (k) => readings.at(-1)[k] - readings[0][k];
    const avg = (a) => round(a.reduce((x, y) => x + y, 0) / a.length);
    console.log(
      JSON.stringify({
        users,
        burst,
        identity,
        count,
        peak,
        rps: round((count * 1000) / elapsed),
        avg: avg(times),
        p50: p(0.5),
        p95: p(0.95),
        p99: p(0.99),
        errors,
        timeouts,
        hostCPU: round(100 * (1 - (end[1] - cpu[1]) / (end[0] - cpu[0]))),
        minMB,
        db: max(1),
        sql: avg(readings.map((r) => r[0])),
        redisMB: round(max(2) / 1048576),
        hits: delta(3),
        misses: delta(4),
        generatorCPU: round((cost.user + cost.system) / elapsed / 10),
        rss: round(process.memoryUsage().rss / 1048576),
        lag: round(wait.percentile(99) / 1e6),
      }),
    );
    if (stop || errors || p(0.95) > 2000 || !count)
      throw Error("Safety threshold reached. Inspect results before retrying.");
    await sleep(1000);
  }
} finally {
  probe.stdin.end();
  wait.disable();
}

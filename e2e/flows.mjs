import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
const origin = "http://localhost:8080";
const id = randomBytes(6).toString("hex");
const member = id + "@example.test",
  staff = "staff" + member;
const pwd = randomBytes(20).toString("hex");
const shell = (code, input = "") =>
  execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "backend",
      "python",
      "manage.py",
      "shell",
      "-c",
      code,
    ],
    { input, stdio: ["pipe", "ignore", "inherit"] },
  );
const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ baseURL: origin });
page.setDefaultTimeout(30000);
const fill = (name, value) =>
  page
    .locator('[name="' + name + '"]')
    .first()
    .fill(value);
const click = async (name) => {
  if (
    page.viewportSize().width <= 900 &&
    [
      "Programs",
      "Body",
      "Profile",
      "Recommendations",
      "Help",
      "Nutrition",
      "Settings",
      "Personal records",
      "Activity",
      "Recovery",
    ].includes(name)
  ) {
    await page.getByRole("button", { name: "More", exact: true }).click();
  }
  await page.getByRole("button", { name, exact: true }).first().click();
};
const mail = "http://127.0.0.1:8025/api/v1";
const seen = new Set();
async function otp(email, remember = false) {
  await page.waitForURL((url) =>
    ["/verify-otp", "/performance-hub/sign-in"].includes(url.pathname),
  );
  for (let i = 0; i < 35; i++) {
    const { messages } = await fetch(mail + "/messages").then((r) => r.json());
    const item = messages.find(
      (m) =>
        !seen.has(m.ID) &&
        m.To[0].Address === email &&
        m.Subject.includes("Verification code"),
    );
    if (item) {
      seen.add(item.ID);
      const body = await fetch(mail + "/message/" + item.ID).then((r) =>
        r.json(),
      );
      await fill("code", body.Text.match(/\b\d{6}\b/)[0]);
      if (remember) await page.getByLabel("Remember this device").check();
      await click("Verify code");
      return;
    }
    await page.waitForTimeout(500);
  }
  throw Error("Mailpit delivery timeout");
}
async function login(email, pass) {
  await page.goto("/account");
  await fill("email", email);
  await fill("password", pass);
  await click("Sign in");
  await otp(email);
  await page.waitForURL("**/account");
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible({ timeout: 12000 });
}
page.on("response", (r) => {
  if (r.status() >= 400) console.log(r.url(), r.status());
});
page.on("pageerror", (e) => console.log(e.message));
try {
  shell(
    "from apps.accounts.models import User; import sys; u=User(email='" +
      staff +
      "',name='Test',role='owner');u.set_password(sys.stdin.read());u.save()",
    pwd,
  );
  await login(staff, pwd);
  console.log("staff login passed");
  await page.goto("/admin");
  page.on("dialog", (d) => d.accept());
  await click("Events");
  await click("New");
  await fill("title", "Test " + id);
  await fill("starts", "2035-10-20T14:00");
  await fill("capacity", "1");
  await page.locator("[name=published]").check();
  await click("Save");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/events/test-" + id);
  await expect(page.locator("h1")).toContainText(id);
  console.log("event publishing passed");
  await page.goto("/admin");
  await click("Media library");
  await click("New");
  await fill("alt", "Test " + id);
  await fill("x", "50");
  await fill("y", "50");
  await page
    .locator("input[type=file]")
    .setInputFiles("backend/seed_assets/9.jpg");
  await page.locator("[name=permission]").check();
  await click("Save");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Search records").fill(id);
  await expect(page.locator("article").getByText("ready")).toBeVisible({
    timeout: 20000,
  });
  console.log("media upload passed");
  await page.goto("/performance-hub");
  await page.waitForURL("**/performance-hub/sign-in");
  await page.getByRole("link", { name: "Sign up", exact: true }).click();
  await fill("name", "Member");
  await fill("age", "23");
  await fill("email", member);
  await fill("password", pwd);
  await fill("confirmation", pwd);
  await click("Continue");
  await page
    .getByRole("combobox", { name: "Training level" })
    .selectOption("Intermediate");
  await page.getByLabel("Country").fill("Pakistan");
  await page.getByLabel("Weight (kg)", { exact: true }).fill("70");
  await click("Continue");
  await click("Create account");
  await page.waitForURL("**/performance-hub/sign-in");
  await expect(page.getByText(/Account created/)).toBeVisible();
  await fill("email", member);
  await fill("password", pwd);
  await click("Sign in");
  await otp(member, true);
  await page.waitForURL("**/performance-hub");
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "crew_hub",
  );
  expect(
    cookie.httpOnly && cookie.expires > Date.now() / 1000 + 86400,
  ).toBeTruthy();
  const second = await chromium.launch({ channel: "chromium" });
  try {
    const reopened = await second.newPage({
      baseURL: origin,
      storageState: { cookies: [cookie], origins: [] },
    });
    await reopened.goto("/performance-hub");
    await expect(reopened.getByText("Welcome, Member")).toBeVisible();
    expect(
      (await reopened.request.get("/api/v1/admin/overview/")).status(),
    ).toBe(403);
    await reopened.goto("/admin");
    await expect(
      reopened.getByRole("heading", { name: /403/ }).first(),
    ).toBeVisible();
    expect((await page.request.get("/api/v1/admin/overview/")).status()).toBe(
      200,
    );
  } finally {
    await second.close();
  }
  await click("AI Coach");
  await expect(page.getByRole("dialog", { name: "AI Coach" })).toBeVisible();
  for (const size of ["Compact", "Large", "Maximize", "Default"]) {
    await click(size);
    await expect(
      page.getByRole("dialog", { name: "AI Coach" }),
    ).toHaveAttribute("data-size", size);
  }
  await click("Minimize coach");
  await click("Profile");
  await expect(page.getByText("Pakistan", { exact: true })).toBeVisible();
  await click("Edit assessment & goals");
  await page.getByLabel("City").fill("Faisalabad");
  await click("Continue");
  await click("Continue");
  await click("Save record");
  const saved = () => expect(page.getByText("Record saved.")).toBeVisible();
  await saved();
  await page.reload();
  await click("Profile");
  await expect(page.getByText("Faisalabad", { exact: true })).toBeVisible();
  await click("Workout");
  await click("Custom workout");
  await page.getByLabel("Exercise", { exact: true }).fill("Bench dip");
  await page.getByLabel("Completed", { exact: true }).check();
  await page.getByLabel("Reps per set").fill("7");
  await click("Save record");
  await saved();
  await page.reload();
  await click("Analytics");
  await click("7d");
  await page
    .getByRole("combobox", { name: "Performance metric" })
    .selectOption("Exercise · Bench dip · reps");
  await expect(page.locator(".chart output")).toContainText(
    "7 · Exercise · Bench dip",
  );

  await click("Skills");
  await click("Track custom skill");
  await page.getByLabel("Skill", { exact: true }).fill("Front Lever");
  await page.getByLabel("Current progression").fill("Tuck");
  await click("Save record");
  await saved();
  await click("Log practice");
  await page.getByLabel("Best hold (seconds)").fill("5");
  await click("Save record");
  await saved();
  await click("View details →");
  await expect(page.getByText(/30-day best at Tuck/)).toContainText(
    "5 seconds",
  );
  await page.goBack();
  await expect(page.getByText("Skill journal")).toBeVisible();
  await click("Nutrition");
  await click("Add meal");
  await page.getByLabel("Meal", { exact: true }).fill("Lunch");
  await page.getByLabel("Protein (g)").fill("25");
  await click("Save record");
  await saved();
  await expect(page.getByText(/protein 25/).first()).toBeVisible();
  await click("Programs");
  await click("Build custom program");
  await page.getByLabel("Program name").fill("Strength");
  await click("+ Add exercise");
  await page.getByLabel("Exercise", { exact: true }).fill("Row");
  for (let day = 1; day < 7; day++) {
    await page.locator(".weekPicker button").nth(day).click();
    await click("+ Add exercise");
    await page.getByLabel("Exercise", { exact: true }).fill("Row " + day);
    await page.getByLabel("Reps per set").fill("5");
  }
  await click("Save record");
  await saved();
  await click("View details →");
  await expect(page.getByText("Recurring schedule")).toBeVisible();
  await expect(
    page.getByText(/0 of 1 scheduled sessions completed/),
  ).toBeVisible();
  await click("Workout");
  await click("Rest instead");
  await click("Save record");
  await saved();
  await expect(page.getByText("Resume planned workout")).toBeVisible();
  await click("Collapse sidebar");
  await click("Expand sidebar");
  await click("Settings");
  await click("Light");
  await click("Copper");
  await page.getByLabel("Latest weight").uncheck();
  await page.reload();
  await expect(
    page.locator(".workspace[data-theme=Light][data-accent=Copper]"),
  ).toBeVisible();
  await expect(page.getByLabel("Latest weight")).not.toBeChecked();
  await click("System");
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator(".workspace")).toHaveAttribute(
      "data-theme",
      new RegExp(colorScheme, "i"),
    );
  }
  await click("Restore defaults");
  await expect(page.getByLabel("Latest weight")).toBeChecked();
  await expect(
    page.locator(".workspace[data-theme=Dark][data-accent=Gold]"),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  for (const section of [
    "Overview",
    "Analytics",
    "Body",
    "Profile",
    "Recommendations",
    "Help",
    "Workout",
  ]) {
    await click(section);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  console.log(
    "persistent member session, journal, analytics and mobile hub passed",
  );
  await click("Sign out");
  await page.waitForURL("**/performance-hub/sign-in");
  expect((await page.request.get("/api/v1/hub/summary/")).status()).toBe(403);
  await fill("email", member);
  await fill("password", pwd);
  await click("Sign in");
  await page.waitForURL("**/performance-hub");
  await click("Profile");
  await page.getByText("Account settings & trusted sessions").click();
  await click("Forget device");
  await page.waitForURL("**/performance-hub/sign-in");
  console.log("remembered password sign-in and device revocation passed");
  await page.goto("/account");
  await click("Sign out");
  await page.waitForURL("**/login");
  await login(member, pwd);
  await page.goto("/events/test-" + id);
  await page.getByRole("checkbox").check();
  await click("Register");
  await expect(page.getByText(/Registered/)).toBeVisible();
  await page.goto("/account");

  await click("Cancel reservation");
  await expect(page.getByText("Browse events")).toBeVisible();
  console.log("member login and registration passed");
  await click("Sign out");
  await page.waitForURL("**/login");
  await page.waitForTimeout(61000);
  await page.goto("/forgot-password");
  await fill("email", member);
  await click("Send code");
  await otp(member);
  await page.waitForURL("**/reset-password");
  await fill("new_password", pwd + "new");
  await click("Set password");
  await page.waitForURL("**/login");
  await login(member, pwd + "new");
  console.log("password reset passed");
  await page.setViewportSize({ width: 320, height: 650 });
  await click("Open menu");
  await page.getByRole("dialog").getByText("Skills", { exact: true }).click();
  await page.waitForURL("**/skills");
  for (const theme of ["Dark", "Light"]) await click(theme + " theme");
  console.log("mobile navigation and themes passed");
} catch (e) {
  console.log(
    "At",
    page.url(),
    await page.locator("[role=alert]").allTextContents(),
  );
  throw e;
} finally {
  await browser.close();
  shell(
    "from apps.accounts.models import User,Challenge;from apps.core.models import Media,Entry; emails=['" +
      member +
      "','" +
      staff +
      "'];User.objects.filter(email__in=emails).delete();Challenge.objects.filter(email__in=emails).delete();Entry.objects.filter(slug='test-" +
      id +
      "').delete();m=Media.objects.filter(alt='Test " +
      id +
      "').first();m and [f.delete(save=False) for f in [m.file,m.small] if f];m and m.delete()",
  );
}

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
const click = (name) =>
  page.getByRole("button", { name, exact: true }).first().click();
const mail = "http://127.0.0.1:8025/api/v1";
const seen = new Set();
async function otp(email) {
  await page.waitForURL("**/verify-otp");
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
      await click("Verify code");
      return;
    }
    await page.waitForTimeout(500);
  }
  throw Error("Mailpit delivery timeout");
}
async function login(email, pass) {
  await page.goto("/login");
  await fill("email", email);
  await fill("password", pass);
  await click("Sign in");
  if (email === staff) await otp(staff);
  await page.waitForURL("**/account");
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
  await page.goto("/signup");
  await page.waitForSelector("h1");
  console.log(
    await page.locator("h1").allTextContents(),
    await page.locator("input").evaluateAll((xs) => xs.map((x) => x.name)),
  );
  await fill("name", "Test " + id);
  await fill("email", member);
  await fill("age", "23");
  await click("Send code");
  await otp(member);
  await page.waitForURL("**/reset-password");
  await fill("new_password", pwd);
  await click("Set password");
  await page.waitForURL("**/account");
  console.log("signup passed");
  await page.goto("/join");
  await fill("phone", "00000000000");
  await fill("area", "Test");
  await fill("goals", "Testing");
  for (const name of ["consent", "medical"])
    await page.locator("input[name=" + name + "]").check();
  await click("Submit application");
  await expect(page.getByText("Application · Pending")).toBeVisible({
    timeout: 12000,
  });
  console.log("application passed");
  await page.goto("/account");
  await click("Sign out");
  await page.waitForURL("**/login");
  await login(staff, pwd);
  console.log("staff login passed");
  await page.goto("/admin");
  await click("Join applications");
  page.on("dialog", (d) => d.accept());
  await page
    .locator("article")
    .filter({ hasText: id })
    .getByText("Approved", { exact: true })
    .click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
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
  console.log("approval and event publishing passed");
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
  await page.goto("/account");
  await click("Sign out");
  await page.waitForURL("**/login");
  await login(member, pwd);
  await page.goto("/events/test-" + id);
  await page.getByRole("checkbox").check();
  await click("Register");
  await expect(page.getByText(/Registered/)).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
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
  for (const theme of ["Dark", "Light"])
    await page.getByLabel("Theme", { exact: true }).selectOption(theme);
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

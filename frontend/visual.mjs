import { chromium, firefox, webkit } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import fs from 'node:fs'
const origin = 'http://localhost:8080'
for (const engine of process.env.QUICK
  ? [chromium]
  : [chromium, firefox, webkit].filter(
      (e) => !process.env.ENGINE || e.name() === process.env.ENGINE,
    )) {
  const browser = await engine.launch(
    engine === chromium
      ? { channel: 'chromium' }
      : engine === webkit
        ? { executablePath: process.env.WEBKIT_EXECUTABLE }
        : {},
  )
  try {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.error(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 150))
    })
    for (const path of process.env.QUICK
      ? ['/']
      : [
          '/',
          '/skills',
          '/programs',
          '/account',
          '/community',
          '/contact',
          '/faq',
          '/shop/parallettes',
          '/skills/handstand',
          '/reels',
          '/shop',
          '/about',
          '/calisthenics',
          '/events',
          '/skills/planche',
          '/athletes',
          '/locations',
          '/privacy',
          '/terms',
          '/guidelines',
        ]) {
      const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('h1', { timeout: 8000 })
      console.log(
        engine.name(),
        path,
        response.status(),
        await page.locator('h1').first().innerText(),
      )
      for (const theme of ['Light', 'Dark']) {
        await page.getByRole('button', { name: theme + ' theme' }).click({ timeout: 4000 })
        for (const width of process.env.QUICK
          ? [1440, 390]
          : [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 844, 640]) {
          await page.setViewportSize({
            width,
            height: width === 844 ? 390 : width === 640 ? 450 : width === 390 ? 844 : 900,
          })
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          )
          if (overflow > 1) {
            console.log('OVERFLOW', theme, path, width, overflow)
            process.exitCode = 1
          }
          if (
            engine === chromium &&
            ['/', '/skills', '/programs', '/account', '/community'].includes(path) &&
            [390, 768, 1440].includes(width)
          ) {
            await page.evaluate(() => document.fonts.ready)
            const name = (path.slice(1) || 'home') + '-' + theme + '-' + width
            await page.screenshot({
              path: '../docs/screenshots/' + name + '.jpg',
              quality: 81,
              animations: 'disabled',
            })
            if (!process.env.QUICK && width === 1440) {
              const result = await new AxeBuilder({ page })
                .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
                .analyze()
              fs.writeFileSync('/tmp/axe-' + name + '.json', JSON.stringify(result.violations))
              console.log(
                'axe',
                name,
                result.violations.map((v) => v.id),
              )
            }
          }
        }
      }
    }
  } finally {
    await browser.close()
  }
}

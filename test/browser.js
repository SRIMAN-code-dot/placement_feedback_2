const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
module.exports = async function browserTest(url, secret) {
  const browser = await chromium.launch({ channel: process.env.TEST_BROWSER || 'chrome', headless: true });
  try {
    const errors = [];
    async function open(uid, path, width) {
      const context = await browser.newContext({ viewport: { width, height: 880 } });
      await context.addCookies([{ name: 'cdc_session', value: jwt.sign({ uid, v: 0 }, secret), url }]);
      await context.route('**/*', (route) =>
        route
          .request()
          .url()
          .startsWith(url + '/')
          ? route.continue()
          : route.abort(),
      );
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url + path);
      return page;
    }
    const page = await open(2, '/internships', 390);
    await page.getByRole('heading', { name: 'Electrical intern' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByLabel('Region', { exact: true }).selectOption('Coimbatore and nearby');
    await page.getByRole('heading', { name: 'Electrical intern' }).waitFor();
    await page.getByRole('searchbox', { name: 'Search internships' }).fill('unmatched');
    await page.getByText(/No current matches/).waitFor();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.getByRole('button', { name: 'Save opportunity' }).click();
    await page.getByRole('button', { name: 'Remove bookmark' }).waitFor();
    await page.getByRole('button', { name: 'My applications', exact: true }).first().click();
    await page.getByText('History and verification').first().waitFor();
    const officer = await open(1, '/admin/internships', 1280);
    await officer.getByRole('button', { name: 'Analytics', exact: true }).click();
    await officer.getByText('Unique applicants').waitFor();
    await officer.getByText('Regional coverage and outcomes').waitFor();
    await officer.getByRole('button', { name: 'Sources', exact: true }).click();
    await officer.getByText('Campus and regional priorities').click();
    await officer.getByLabel('Nearby radius (km)').waitFor();
    await officer.getByRole('button', { name: 'Verify documents', exact: true }).click();
    await officer.getByText('Download offer for review').waitFor();
    await officer.getByRole('button', { name: 'Review listings', exact: true }).click();
    await officer.getByRole('heading', { name: 'Electrical intern' }).waitFor();
    await officer.goto(url + '/employers.html');
    await officer.getByLabel('Company', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      'Browser passed: mobile, search, bookmarks, applications, analytics, verification, listings and submission form',
    );
  } finally {
    await browser.close();
  }
};

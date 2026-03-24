# Pattern: Session + Navigate

Use when the agent must interact with a page — click, type, navigate through steps, handle JS-heavy content, or extract data that requires real rendering.

---

## Core Pattern

```typescript
import { Browser } from '@testmuai/browser-cloud';

const client = new Browser();

export interface NavigationResult {
  success: boolean;
  data?: Record<string, unknown>;
  sessionViewerUrl?: string;
  error?: string;
}

export async function navigateAndExtract(url: string, taskDescription: string): Promise<NavigationResult> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 1800000,
    stealthConfig: {
      humanizeInteractions: true,
      randomizeUserAgent: true,
      randomizeViewport: true,
    },
    lambdatestOptions: {
      build: 'Agent: Navigation',
      name: taskDescription.slice(0, 80),
      'LT:Options': {
        username: process.env.LT_USERNAME!,
        accessKey: process.env.LT_ACCESS_KEY!,
        video: true,
        console: true,
      },
    },
  });

  try {
    const browser = await client.puppeteer.connect(session);
    const page = (await browser.pages())[0];

    // Navigate
    await page.goto(url, { waitUntil: 'networkidle2' });

    // Extract data — replace with actual selectors
    const data = await page.evaluate(() => ({
      title: document.title,
      text: document.body.innerText.slice(0, 5000),
    }));

    await browser.close();
    return { success: true, data, sessionViewerUrl: session.sessionViewerUrl };
  } catch (err) {
    return { success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}
```

---

## Form Interaction

```typescript
// Inside the try block, after page.goto():

// Type into fields
await page.type('#search-input', 'query text');

// Click buttons
await page.click('#submit-button');

// Wait for result
await page.waitForSelector('.results', { timeout: 10000 });

// Extract results
const results = await page.$$eval('.result-item', items =>
  items.map(item => ({
    title: item.querySelector('h3')?.textContent?.trim(),
    url: item.querySelector('a')?.href,
    snippet: item.querySelector('p')?.textContent?.trim(),
  }))
);
```

---

## Playwright Variant (better for complex forms)

Use Playwright when you need `page.fill()` or built-in auto-waiting:

```typescript
const session = await client.sessions.create({
  adapter: 'playwright',
  timeout: 1800000,
  stealthConfig: { humanizeInteractions: true, randomizeUserAgent: true },
  lambdatestOptions: { ... },
});

const { browser, context, page } = await client.playwright.connect(session);

await page.goto(url);

// fill() clears and types — better than type() for modern forms
await page.fill('#email', 'user@example.com');
await page.fill('#password', 'password');
await page.click('#login');

// Playwright auto-waits for elements — no explicit waitForSelector needed
await page.click('text=Dashboard');

const content = await page.content();
await browser.close();
```

---

## Handle Dynamic Content

```typescript
// Wait for specific element
await page.waitForSelector('.dynamic-content', { timeout: 15000 });

// Wait for network to be quiet
await page.waitForFunction(() => document.readyState === 'complete');

// Execute JavaScript in browser context
const value = await page.evaluate(() => {
  return window.__SOME_GLOBAL_DATA__;
});

// Scroll to load lazy content
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(2000);
```

---

## Multi-Page Navigation

```typescript
// Navigate through a multi-step flow
await page.goto('https://example.com/step1');
await page.click('#next');
await page.waitForNavigation({ waitUntil: 'networkidle2' });

await page.fill('#form-field', 'value');
await page.click('#submit');
await page.waitForNavigation();

// Current URL after all navigation
const finalUrl = page.url();

// Handle new tabs opened by the page
const [newPage] = await Promise.all([
  new Promise<Page>(resolve => browser.once('targetcreated', async t => resolve(await t.page() as Page))),
  page.click('#open-in-new-tab'),
]);
await newPage.waitForNavigation();
```

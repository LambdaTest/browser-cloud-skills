# Pattern: Quick Actions

Use when the agent needs content from a URL but does not interact beyond loading the page.
No session management: without a `sessionId`, the SDK launches a temporary headless Chrome on the machine running the code (Chrome must be installed there), runs the action and closes it. To run the action in a TestMu AI cloud browser instead, pass the `sessionId` of a registered session page (see "Using Quick Actions with an Existing Session" below).

---

## Scrape

```typescript
import { Browser, ScreenshotResponse, PdfResponse } from '@testmuai/browser-cloud';

const client = new Browser();

export interface ScrapeResult {
  title: string;
  content: string;
  url: string;
  success: boolean;
  error?: string;
}

export async function scrapeUrl(url: string, format: 'markdown' | 'text' | 'html' | 'readability' = 'markdown'): Promise<ScrapeResult> {
  try {
    const result = await client.scrape({
      url,
      format,
      delay: 2000,        // wait for JS-heavy pages
      waitFor: 'body',    // override with specific selector if needed
    });
    return { title: result.title, content: result.content, url: result.url, success: true };
  } catch (err) {
    return { title: '', content: '', url, success: false, error: String(err) };
  }
}
```

**Format guide:**
- `markdown` — best for LLM input (structure + low token count)
- `text` — plain text, minimum tokens, no structure
- `readability` — article extraction (like Reader Mode), great for news/blog
- `html` — raw DOM, use when agent needs to parse structure

---

## Screenshot

```typescript
import fs from 'fs';

export interface ScreenshotResult {
  data: Buffer;
  format: string;
  width: number;
  height: number;
  success: boolean;
  error?: string;
}

export async function screenshotUrl(url: string, outputPath?: string): Promise<ScreenshotResult> {
  try {
    const result = (await client.screenshot({
      url,
      fullPage: true,
      format: 'png',
      delay: 1500,
    })) as ScreenshotResponse;
    if (outputPath) fs.writeFileSync(outputPath, result.data);
    return { ...result, success: true };
  } catch (err) {
    return { data: Buffer.alloc(0), format: 'png', width: 0, height: 0, success: false, error: String(err) };
  }
}
```

---

## PDF Generation

```typescript
export interface PdfResult {
  data: Buffer;
  pageCount: number;
  success: boolean;
  error?: string;
}

export async function generatePdf(url: string, outputPath?: string): Promise<PdfResult> {
  try {
    const result = (await client.pdf({
      url,
      format: 'A4',
      printBackground: true,
      margin: { top: '1cm', right: '1cm', bottom: '1cm', left: '1cm' },
    })) as PdfResponse;
    if (outputPath) fs.writeFileSync(outputPath, result.data);
    return { ...result, success: true };
  } catch (err) {
    return { data: Buffer.alloc(0), pageCount: 0, success: false, error: String(err) };
  }
}
```

---

## Using Quick Actions with an Existing Session

To run Quick Actions in a cloud browser, or when the target page requires authentication or tunnel access, register the session page first:

```typescript
const session = await client.sessions.create({ adapter: 'puppeteer', ... });
const browser = await client.puppeteer.connect(session);
const page = (await browser.pages())[0];

// Login here...

// Register so Quick Actions use this authenticated session
client.quick.registerSessionPage(session.id, page);

const result = await client.scrape({
  url: 'https://app.example.com/dashboard',
  sessionId: session.id,
  format: 'markdown',
});
```

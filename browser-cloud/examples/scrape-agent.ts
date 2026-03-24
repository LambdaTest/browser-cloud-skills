// scrape-agent.ts
// Standalone agent that scrapes multiple URLs and returns structured content.
// Run from repo root: npm run example:scrape
// Or: npx ts-node browser-cloud/examples/scrape-agent.ts
// Requires: LT_USERNAME and LT_ACCESS_KEY in .env

import { Browser } from '@testmuai/browser-cloud';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Browser();

process.on('SIGINT', async () => {
  await client.sessions.releaseAll();
  process.exit(0);
});

export interface ScrapeResult {
  url: string;
  title: string;
  content: string;
  sessionViewerUrl?: string;
  success: boolean;
  error?: string;
}

export async function scrapeWithAgent(url: string): Promise<ScrapeResult> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 900000,
    stealthConfig: {
      humanizeInteractions: false,  // not needed for scraping
      randomizeUserAgent: true,
      randomizeViewport: true,
    },
    lambdatestOptions: {
      build: 'Scrape Agent',
      name: `Scrape: ${url.slice(0, 60)}`,
      'LT:Options': {
        username: process.env.LT_USERNAME!,
        accessKey: process.env.LT_ACCESS_KEY!,
        video: false,
        console: true,
      },
    },
  });

  try {
    const browser = await client.puppeteer.connect(session);
    const page = (await browser.pages())[0];

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });

    const result = await page.evaluate(() => ({
      title: document.title,
      content: document.body.innerText,
      metaDescription: document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
    }));

    await browser.close();

    return {
      url,
      title: result.title,
      content: result.content.slice(0, 10000),
      sessionViewerUrl: session.sessionViewerUrl,
      success: true,
    };
  } catch (err) {
    return { url, title: '', content: '', success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}

// Batch scrape with controlled concurrency
export async function batchScrape(urls: string[], concurrency = 3): Promise<ScrapeResult[]> {
  const results: ScrapeResult[] = [];

  for (let i = 0; i < urls.length; i += concurrency) {
    const batch = urls.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map(url => scrapeWithAgent(url)));
    results.push(...batchResults);
    console.log(`Scraped ${Math.min(i + concurrency, urls.length)} / ${urls.length}`);
  }

  return results;
}

// Demo
async function main() {
  const urls = [
    'https://testmuai.com',
    'https://news.ycombinator.com',
  ];

  const results = await batchScrape(urls);

  for (const r of results) {
    console.log(`\n--- ${r.url} ---`);
    console.log(`Title: ${r.title}`);
    console.log(`Content preview: ${r.content.slice(0, 200)}`);
    if (r.sessionViewerUrl) console.log(`Session viewer: ${r.sessionViewerUrl}`);
    if (!r.success) console.error(`Error: ${r.error}`);
  }
}

main().catch(console.error);

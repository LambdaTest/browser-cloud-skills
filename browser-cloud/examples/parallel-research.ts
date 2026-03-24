// parallel-research.ts
// Agent that researches multiple URLs concurrently and synthesizes findings.
// Run from repo root: npm run example:parallel
// Or: npx ts-node browser-cloud/examples/parallel-research.ts

import { Browser } from '@testmuai/browser-cloud';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Browser();

process.on('SIGINT', async () => {
  console.log('\nInterrupted — releasing all sessions...');
  await client.sessions.releaseAll();
  process.exit(0);
});

export interface ResearchResult {
  url: string;
  title: string;
  content: string;
  sessionViewerUrl?: string;
  durationMs: number;
  success: boolean;
  error?: string;
}

async function researchUrl(url: string, index: number): Promise<ResearchResult> {
  const start = Date.now();

  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 900000,
    stealthConfig: {
      randomizeUserAgent: true,
      randomizeViewport: true,
    },
    lambdatestOptions: {
      build: 'Parallel Research Agent',
      name: `Research ${index + 1}: ${url.slice(8, 50)}`,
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

    // Use Quick Action with the registered session page for richer extraction
    client.quick.registerSessionPage(session.id, page);
    const scraped = await client.scrape({ url, format: 'markdown', sessionId: session.id });

    await browser.close();

    return {
      url,
      title: scraped.title,
      content: scraped.content.slice(0, 8000),
      sessionViewerUrl: session.sessionViewerUrl,
      durationMs: Date.now() - start,
      success: true,
    };
  } catch (err) {
    return {
      url, title: '', content: '',
      durationMs: Date.now() - start,
      success: false, error: String(err),
    };
  } finally {
    await client.sessions.release(session.id);
  }
}

export async function parallelResearch(
  urls: string[],
  maxConcurrency = 5
): Promise<ResearchResult[]> {
  console.log(`Starting parallel research: ${urls.length} URLs, max ${maxConcurrency} concurrent`);

  const results: ResearchResult[] = [];
  let completed = 0;

  for (let i = 0; i < urls.length; i += maxConcurrency) {
    const batch = urls.slice(i, i + maxConcurrency);
    const batchResults = await Promise.all(
      batch.map((url, j) => researchUrl(url, i + j))
    );
    results.push(...batchResults);
    completed += batch.length;
    console.log(`Progress: ${completed}/${urls.length} complete`);
  }

  const successCount = results.filter(r => r.success).length;
  const avgDuration = Math.round(results.reduce((s, r) => s + r.durationMs, 0) / results.length);
  console.log(`\nDone: ${successCount}/${results.length} succeeded. Avg duration: ${avgDuration}ms`);

  return results;
}

// Demo
async function main() {
  const competitorUrls = [
    'https://testmuai.com',
    'https://browserless.io',
    'https://www.browserstack.com',
  ];

  const results = await parallelResearch(competitorUrls, 3);

  for (const r of results) {
    console.log(`\n── ${r.url} (${r.durationMs}ms) ──`);
    if (r.success) {
      console.log(`Title: ${r.title}`);
      console.log(`Preview: ${r.content.slice(0, 300)}...`);
    } else {
      console.error(`Error: ${r.error}`);
    }
  }
}

main().catch(console.error);

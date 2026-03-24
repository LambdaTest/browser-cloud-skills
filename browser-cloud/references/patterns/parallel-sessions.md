# Pattern: Parallel Sessions

Use when an agent runs multiple browser tasks concurrently — price monitoring across sites, competitive research, batch form submissions, or multi-threaded crawling.

---

## Core Pattern

```typescript
import { Browser } from '@testmuai/browser-cloud';

const client = new Browser();

// Shutdown handler — critical for parallel workloads
process.on('SIGINT', async () => {
  console.log('Releasing all sessions...');
  await client.sessions.releaseAll();
  process.exit(0);
});

export interface ParallelResult {
  url: string;
  success: boolean;
  data?: unknown;
  error?: string;
}

async function taskForUrl(url: string, index: number): Promise<ParallelResult> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 900000,   // 15 min per session
    stealthConfig: { randomizeUserAgent: true, randomizeViewport: true },
    lambdatestOptions: {
      build: 'Agent: Parallel Research',
      name: `Task ${index + 1}: ${url.slice(0, 50)}`,
      'LT:Options': {
        username: process.env.LT_USERNAME!,
        accessKey: process.env.LT_ACCESS_KEY!,
        video: true,
      },
    },
  });

  try {
    const browser = await client.puppeteer.connect(session);
    const page = (await browser.pages())[0];

    await page.goto(url, { waitUntil: 'networkidle2' });

    const data = await page.evaluate(() => ({
      title: document.title,
      content: document.body.innerText.slice(0, 2000),
    }));

    await browser.close();
    return { url, success: true, data };
  } catch (err) {
    return { url, success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}

export async function runParallel(urls: string[]): Promise<ParallelResult[]> {
  console.log(`Starting ${urls.length} parallel sessions...`);
  return Promise.all(urls.map((url, i) => taskForUrl(url, i)));
}
```

---

## Controlled Concurrency (Batching)

When you need to limit simultaneous sessions (e.g. stay within plan limits):

```typescript
async function runBatched(urls: string[], batchSize = 5): Promise<ParallelResult[]> {
  const results: ParallelResult[] = [];

  for (let i = 0; i < urls.length; i += batchSize) {
    const batch = urls.slice(i, i + batchSize);
    console.log(`Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(urls.length / batchSize)}`);
    const batchResults = await Promise.all(batch.map((url, j) => taskForUrl(url, i + j)));
    results.push(...batchResults);
  }

  return results;
}
```

---

## Session Monitoring

```typescript
// List all currently active sessions
const activeSessions = client.sessions.list();
console.log(`Active sessions: ${activeSessions.length}`);

// Get live details for a specific session
const details = await client.sessions.liveDetails(session.id);
console.log(`Session ${session.id} — open tabs: ${details.pages.length}`);
console.log(`Watch live: ${details.sessionViewerUrl}`);
```

---

## Tips for Parallel Workloads

- Set `randomizeUserAgent: true` and `randomizeViewport: true` — each session gets a different fingerprint automatically
- Use `build` to group all parallel sessions under one build name in the dashboard
- Use `name` to identify individual tasks — include the URL or task index
- Add `SIGINT` handler — if the process is killed, `releaseAll()` prevents orphaned sessions
- For very large batches (50+ URLs), use batching with `batchSize` appropriate to your plan

// langchain-browser-tool.ts
// Drop-in LangChain Tools for any agent chain. Works with gpt-4o, claude, and any LLM.
// Run from repo root: npm run example:langchain
// Or: npx ts-node browser-cloud/examples/langchain-browser-tool.ts
// Requires: LT_USERNAME, LT_ACCESS_KEY, OPENAI_API_KEY in .env
//
// Exports three tool variants:
//   BrowserCloudScrape        — simple scrape, returns markdown string
//   BrowserCloudScreenshot    — full-page screenshot, returns capture details
//   BrowserCloudMultiAction   — one tool handling scrape/screenshot/navigate via JSON input
//   BrowserCloudStructured    — scrape returning typed { title, content, url } (for structured chains)

import { Tool } from 'langchain/tools';
import { ChatOpenAI } from '@langchain/openai';
import { AgentExecutor, createOpenAIFunctionsAgent } from 'langchain/agents';
import { ChatPromptTemplate, MessagesPlaceholder } from '@langchain/core/prompts';
import { Browser } from '@testmuai/browser-cloud';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Browser();

// ─── Tool 1: Simple Scrape ───────────────────────────────────────────────────
// Best for: research agents that just need to read pages.
// Input: raw URL string.

export class BrowserCloudScrape extends Tool {
  name = 'scrape_url';
  description = 'Scrape content from any URL using a real cloud browser. Returns the page title and full content as markdown. Use when you need information from a specific webpage. Input must be a valid URL starting with https://.';

  async _call(url: string): Promise<string> {
    try {
      const result = await client.scrape({
        url: url.trim(),
        format: 'markdown',
        delay: 2000,
      });
      return `# ${result.title}\nSource: ${result.url}\n\n${result.content.slice(0, 10000)}`;
    } catch (err) {
      return `Failed to scrape ${url}: ${String(err)}`;
    }
  }
}

// ─── Tool 2: Screenshot ──────────────────────────────────────────────────────
// Best for: visual verification tasks.
// Input: raw URL string.

export class BrowserCloudScreenshot extends Tool {
  name = 'screenshot_url';
  description = 'Take a full-page screenshot of a URL. Returns capture details. Use when you need to verify the visual state of a page. Input: the URL.';

  async _call(url: string): Promise<string> {
    const session = await client.sessions.create({
      adapter: 'puppeteer',
      timeout: 300000,
      lambdatestOptions: {
        build: 'LangChain Agent',
        name: `Screenshot: ${url.slice(0, 50)}`,
        'LT:Options': {
          username: process.env.LT_USERNAME!,
          accessKey: process.env.LT_ACCESS_KEY!,
          video: false,
        },
      },
    });

    try {
      const browser = await client.puppeteer.connect(session);
      const page = (await browser.pages())[0];
      await page.goto(url, { waitUntil: 'networkidle2' });
      const shot = await page.screenshot({ fullPage: true });
      await browser.close();
      return `Screenshot captured (${(shot as Buffer).length} bytes). Session viewer: ${session.sessionViewerUrl}`;
    } catch (err) {
      return `Screenshot failed: ${String(err)}`;
    } finally {
      await client.sessions.release(session.id);
    }
  }
}

// ─── Tool 3: Multi-Action ────────────────────────────────────────────────────
// Best for: agents that need scrape + screenshot + page inspection in one tool.
// Input: JSON string { action, url, format?, instructions? }
// Reduces tool count in the agent — fewer tools = more reliable tool selection.

export class BrowserCloudMultiAction extends Tool {
  name = 'browser-cloud';
  description = `
    Control a real cloud browser. Input: JSON string with fields:
      - action: "scrape" | "screenshot" | "navigate"
      - url: the URL to visit
      - format?: "markdown" | "text" | "html" | "readability" (scrape only, default: markdown)
      - instructions?: describe what to do on the page (navigate only)
    Examples:
      {"action":"scrape","url":"https://example.com"}
      {"action":"screenshot","url":"https://example.com"}
      {"action":"navigate","url":"https://app.example.com","instructions":"check if login form is present"}
  `.trim();

  async _call(input: string): Promise<string> {
    let parsed: { action: string; url: string; format?: string; instructions?: string };

    try {
      parsed = JSON.parse(input);
    } catch {
      // Treat raw input as a URL to scrape
      parsed = { action: 'scrape', url: input.trim() };
    }

    const { action, url, format = 'markdown' } = parsed;

    if (action === 'scrape') {
      try {
        const result = await client.scrape({ url, format: format as any, delay: 2000 });
        return `# ${result.title}\nSource: ${result.url}\n\n${result.content.slice(0, 10000)}`;
      } catch (err) {
        return `Scrape failed: ${String(err)}`;
      }
    }

    if (action === 'screenshot') {
      try {
        const result = await client.screenshot({ url, fullPage: true });
        return `Screenshot captured: ${result.width}x${result.height}px`;
      } catch (err) {
        return `Screenshot failed: ${String(err)}`;
      }
    }

    // navigate — open a session and return page state for the LLM to reason about
    const session = await client.sessions.create({
      adapter: 'puppeteer',
      timeout: 1800000,
      stealthConfig: { humanizeInteractions: true, randomizeUserAgent: true },
      lambdatestOptions: {
        build: 'LangChain Agent',
        name: `Navigate: ${url.slice(0, 50)}`,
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

      const pageState = await page.evaluate(() => ({
        title: document.title,
        url: location.href,
        content: document.body.innerText.slice(0, 5000),
        hasLoginForm: !!document.querySelector('input[type="password"]'),
        forms: Array.from(document.forms).length,
      }));

      await browser.close();
      return JSON.stringify({ ...pageState, sessionViewerUrl: session.sessionViewerUrl });
    } catch (err) {
      return `Navigate failed: ${String(err)}`;
    } finally {
      await client.sessions.release(session.id);
    }
  }
}

// ─── Tool 4: Structured Output ───────────────────────────────────────────────
// Best for: chains that need typed data back (not just a string).
// Returns JSON string { title, content, url, success } — parse in your chain.

export class BrowserCloudStructured extends Tool {
  name = 'scrape_structured';
  description = 'Scrape a URL and return structured JSON with title, content, and source URL. Use when downstream steps need to process the scraped data programmatically. Input: the URL.';

  async _call(url: string): Promise<string> {
    try {
      const result = await client.scrape({ url: url.trim(), format: 'markdown', delay: 1500 });
      return JSON.stringify({
        success: true,
        title: result.title,
        content: result.content.slice(0, 8000),
        url: result.url,
        metadata: result.metadata ?? {},
      });
    } catch (err) {
      return JSON.stringify({ success: false, error: String(err), url });
    }
  }
}

// ─── Agent Setup ─────────────────────────────────────────────────────────────

export async function buildBrowserAgent() {
  // Use focused single-purpose tools for simpler agents,
  // or BrowserCloudMultiAction for agents that need full browser control in one tool.
  const tools = [new BrowserCloudScrape(), new BrowserCloudScreenshot()];

  const llm = new ChatOpenAI({ modelName: 'gpt-4o', temperature: 0 });

  const prompt = ChatPromptTemplate.fromMessages([
    [
      'system',
      `You are a research agent with access to a real cloud browser.
Use scrape_url to read any webpage when you need current information.
Use screenshot_url to visually verify a page's state.
Always cite the source URL when presenting information you scraped.`,
    ],
    ['human', '{input}'],
    new MessagesPlaceholder('agent_scratchpad'),
  ]);

  const agent = await createOpenAIFunctionsAgent({ llm, tools, prompt });

  return new AgentExecutor({ agent, tools, verbose: true, maxIterations: 5 });
}

// ─── Demo ─────────────────────────────────────────────────────────────────────

async function main() {
  const executor = await buildBrowserAgent();

  const result = await executor.invoke({
    input: 'What are the main capabilities of TestMu AI Browser Cloud? Visit https://testmuai.com and summarize.',
  });

  console.log('\nAgent answer:');
  console.log(result.output);
}

main().catch(console.error);

# Integration: LangChain

Two LangChain tools that read and screenshot web pages in a TestMu AI cloud browser, and an agent that uses them. Use the **browser-cloud** skill (`SKILL.md`) for session, tunnel and auth-profile guidance.

Besides `@testmuai/browser-cloud`, the tools need `langchain`, `@langchain/core` and `@langchain/openai`. Install them only with the user's OK (SKILL.md rule 7). The agent sends page content to the model provider.

---

## Tools and agent

```typescript
import { Tool } from 'langchain/tools';
import { ChatOpenAI } from '@langchain/openai';
import { AgentExecutor, createOpenAIFunctionsAgent } from 'langchain/agents';
import { ChatPromptTemplate, MessagesPlaceholder } from '@langchain/core/prompts';
import { Browser, ScreenshotResponse } from '@testmuai/browser-cloud';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Browser();

// Opens a cloud browser session, runs one quick action on it and always releases it.
// Quick actions need the sessionId: without it they launch a local Chrome instead.
async function inCloudSession<T>(name: string, action: (sessionId: string) => Promise<T>): Promise<T> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 900000,
    lambdatestOptions: {
      build: 'LangChain Agent',
      name: name.slice(0, 80),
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
    client.quick.registerSessionPage(session.id, (await browser.pages())[0]);
    const result = await action(session.id);
    await browser.close();
    return result;
  } finally {
    await client.sessions.release(session.id);
  }
}

export class BrowserCloudScrape extends Tool {
  name = 'scrape_url';
  description = 'Read a web page in a TestMu AI cloud browser and return its title and text. Use when you need information from a specific page. Input: a URL starting with https://.';

  async _call(input: string): Promise<string> {
    const url = input.trim();
    try {
      const result = await inCloudSession(`Scrape: ${url}`, sessionId =>
        client.scrape({ url, format: 'markdown', delay: 2000, sessionId })
      );
      return `# ${result.title}\nSource: ${result.url}\n\n${result.content.slice(0, 10000)}`;
    } catch (err) {
      return `Failed to read ${url}: ${String(err)}`;
    }
  }
}

export class BrowserCloudScreenshot extends Tool {
  name = 'screenshot_url';
  description = 'Take a full-page screenshot of a web page in a TestMu AI cloud browser. Returns the image size. Input: a URL starting with https://.';

  async _call(input: string): Promise<string> {
    const url = input.trim();
    try {
      const shot = (await inCloudSession(`Screenshot: ${url}`, sessionId =>
        client.screenshot({ url, fullPage: true, sessionId })
      )) as ScreenshotResponse;
      return `Screenshot captured: ${shot.width}x${shot.height}px`;
    } catch (err) {
      return `Screenshot failed for ${url}: ${String(err)}`;
    }
  }
}

export async function buildBrowserAgent() {
  const tools = [new BrowserCloudScrape(), new BrowserCloudScreenshot()];
  const llm = new ChatOpenAI({ modelName: 'gpt-4o', temperature: 0 });

  const prompt = ChatPromptTemplate.fromMessages([
    [
      'system',
      `You are a research agent with access to a TestMu AI cloud browser.
Use scrape_url to read a web page when you need current information.
Use screenshot_url to check how a page looks.
Cite the source URL for anything you read.`,
    ],
    ['human', '{input}'],
    new MessagesPlaceholder('agent_scratchpad'),
  ]);

  const agent = await createOpenAIFunctionsAgent({ llm, tools, prompt });
  return new AgentExecutor({ agent, tools, verbose: true, maxIterations: 5 });
}
```

---

## Notes

- Each tool call opens its own cloud session and releases it in `finally`. For several steps on one page, build the tool on the Session + Navigate pattern (`references/patterns/session-navigate.md`).
- `scrape` and `screenshot` run in the cloud only because they get the session's `sessionId`. Without it they launch a local Chrome (`references/patterns/quick-actions.md`).

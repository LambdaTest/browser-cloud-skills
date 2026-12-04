# Integration: CrewAI

Wrap TestMu AI Browser Cloud as a CrewAI BaseTool for use in crew-based multi-agent workflows. Use the **browser-cloud** skill (`SKILL.md`) for full session, tunnel, and auth-persistence guidance when generating the Node bridge or handlers.

CrewAI is Python-based and the SDK is TypeScript, so the tool runs the browser task in a Node.js subprocess. The bridge needs `@testmuai/browser-cloud`, `typescript` and `ts-node` installed in the project (`npm install @testmuai/browser-cloud` and `npm install --save-dev typescript ts-node`), with the user's OK (SKILL.md rule 7).

---

## Node subprocess bridge

### Node.js bridge script (`browser_bridge.ts`)

```typescript
// browser_bridge.ts — called by Python with JSON args, returns JSON result
import { Browser, ScreenshotResponse } from '@testmuai/browser-cloud';

const client = new Browser();

// Opens a cloud browser session, runs one quick action on it and always releases it.
// Quick actions need the sessionId: without it they launch a local Chrome instead.
async function inCloudSession<T>(name: string, action: (sessionId: string) => Promise<T>): Promise<T> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 900000,
    lambdatestOptions: {
      build: 'CrewAI Agent',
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

async function main() {
  const args = JSON.parse(process.argv[2]);
  const { action, url, format = 'markdown' } = args;

  try {
    if (action === 'scrape') {
      const result = await inCloudSession(`scrape: ${url}`, sessionId =>
        client.scrape({ url, format, delay: 2000, sessionId })
      );
      console.log(JSON.stringify({ success: true, title: result.title, content: result.content.slice(0, 10000) }));
      return;
    }

    if (action === 'screenshot') {
      const result = (await inCloudSession(`screenshot: ${url}`, sessionId =>
        client.screenshot({ url, fullPage: true, sessionId })
      )) as ScreenshotResponse;
      console.log(JSON.stringify({ success: true, size: result.data.length, dimensions: `${result.width}x${result.height}` }));
      return;
    }

    // Full session for interact
    const session = await client.sessions.create({
      adapter: 'puppeteer',
      timeout: 1800000,
      lambdatestOptions: {
        build: 'CrewAI Agent',
        name: `${action}: ${url.slice(0, 50)}`,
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
      const content = await page.evaluate(() => document.body.innerText.slice(0, 8000));
      await browser.close();
      console.log(JSON.stringify({ success: true, content, sessionViewerUrl: session.sessionViewerUrl }));
    } finally {
      await client.sessions.release(session.id);
    }
  } catch (err) {
    console.log(JSON.stringify({ success: false, error: String(err) }));
  }
}

main();
```

### CrewAI Tool (Python)

```python
import subprocess
import json
import os
from crewai_tools import BaseTool
from pydantic import BaseModel, Field
from typing import Literal

class BrowserInput(BaseModel):
    action: Literal["scrape", "screenshot", "interact"] = Field(
        default="scrape",
        description="Type of browser action"
    )
    url: str = Field(description="URL to visit")
    format: Literal["markdown", "text", "html", "readability"] = Field(
        default="markdown",
        description="Content format for scrape action"
    )

class BrowserCloudTool(BaseTool):
    name: str = "browser-cloud"
    description: str = (
        "Visit a website using a real TestMu AI cloud browser. "
        "Use for: reading live webpages, JavaScript-rendered content and "
        "screenshots. Input action + URL."
    )
    args_schema: type[BaseModel] = BrowserInput

    def _run(self, action: str = "scrape", url: str = "", format: str = "markdown") -> str:
        bridge_path = os.path.join(os.path.dirname(__file__), "browser_bridge.ts")
        args = json.dumps({"action": action, "url": url, "format": format})

        result = subprocess.run(
            ["node", "-r", "ts-node/register", bridge_path, args],  # ts-node from the project's node_modules
            capture_output=True,
            text=True,
            timeout=120,
            env={**os.environ}  # passes LT_USERNAME, LT_ACCESS_KEY through
        )

        if result.returncode != 0:
            return f"Browser error: {result.stderr}"

        try:
            data = json.loads(result.stdout)
            if not data.get("success"):
                return f"Browser task failed: {data.get('error')}"
            return data.get("content") or json.dumps(data)
        except json.JSONDecodeError:
            return result.stdout
```

### CrewAI Usage

```python
from crewai import Agent, Task, Crew

browser_tool = BrowserCloudTool()

researcher = Agent(
    role="Web Researcher",
    goal="Gather accurate, up-to-date information from the web",
    backstory="You are an expert at finding and extracting information from websites.",
    tools=[browser_tool],
    verbose=True
)

research_task = Task(
    description="Research the latest features of TestMu AI Browser Cloud. Visit their documentation and summarize the key capabilities.",
    expected_output="A structured summary of Browser Cloud features, capabilities, and use cases.",
    agent=researcher
)

crew = Crew(agents=[researcher], tasks=[research_task], verbose=True)
result = crew.kickoff()
print(result)
```

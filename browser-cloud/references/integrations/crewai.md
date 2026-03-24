# Integration: CrewAI

Wrap TestMu AI Browser Cloud as a CrewAI BaseTool for use in crew-based multi-agent workflows. Use the **browser-cloud** skill (`SKILL.md`) for full session, tunnel, and auth-persistence guidance when generating the Node bridge or handlers.

CrewAI is Python-based. The SDK is TypeScript. Two approaches:
1. **Node.js subprocess bridge** — Python spawns a Node.js process that runs the browser task
2. **REST API bridge** — when the TestMu Browser Cloud REST API ships, call it directly from Python

---

## Approach 1: Node subprocess bridge (available now)

### Node.js bridge script (`browser_bridge.ts`)

```typescript
// browser_bridge.ts — called by Python with JSON args, returns JSON result
import { Browser } from '@testmuai/browser-cloud';

const client = new Browser();

async function main() {
  const args = JSON.parse(process.argv[2]);
  const { action, url, format = 'markdown' } = args;

  try {
    if (action === 'scrape') {
      const result = await client.scrape({ url, format, delay: 2000 });
      console.log(JSON.stringify({ success: true, title: result.title, content: result.content.slice(0, 10000) }));
      return;
    }

    if (action === 'screenshot') {
      const result = await client.screenshot({ url, fullPage: true });
      console.log(JSON.stringify({ success: true, size: result.data.length, dimensions: `${result.width}x${result.height}` }));
      return;
    }

    // Full session for interact
    const session = await client.sessions.create({
      adapter: 'puppeteer',
      timeout: 1800000,
      stealthConfig: { humanizeInteractions: true, randomizeUserAgent: true },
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
        "Visit any website using a real cloud browser with stealth mode. "
        "Use for: reading live webpages, JavaScript-rendered content, pages behind "
        "bot detection, screenshots. Input action + URL."
    )
    args_schema: type[BaseModel] = BrowserInput

    def _run(self, action: str = "scrape", url: str = "", format: str = "markdown") -> str:
        bridge_path = os.path.join(os.path.dirname(__file__), "browser_bridge.ts")
        args = json.dumps({"action": action, "url": url, "format": format})

        result = subprocess.run(
            ["npx", "ts-node", bridge_path, args],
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

---

## Approach 2: REST API bridge (when available)

When the TestMu Browser Cloud REST API ships, replace the subprocess with a direct HTTP call:

```python
import httpx

class BrowserCloudRestTool(BaseTool):
    name: str = "browser-cloud-rest"
    description: str = "Browse any URL using TestMu AI Browser Cloud REST API."
    args_schema: type[BaseModel] = BrowserInput

    def _run(self, action: str = "scrape", url: str = "", format: str = "markdown") -> str:
        response = httpx.post(
            "https://api.testmuai.com/v1/scrape",  # planned endpoint
            json={"url": url, "format": format},
            headers={"Authorization": f"Bearer {os.environ['LT_ACCESS_KEY']}"},
            timeout=60
        )
        data = response.json()
        return data.get("content", str(data))
```

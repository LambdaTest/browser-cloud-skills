# Integration: OpenAI Function Calling / Tool Use

Use TestMu AI Browser Cloud as a tool in any OpenAI-compatible agent loop (GPT-4o, GPT-4-turbo, or any model supporting function calling). Pair these definitions with the **browser-cloud** skill (`SKILL.md`) so the model follows the right session, stealth, and cleanup patterns.

---

## Tool Definition

```typescript
export const browserCloudTools = [
  {
    type: 'function' as const,
    function: {
      name: 'browse_url',
      description: 'Visit a URL with a real cloud browser and return the page content as markdown. Use for any task that requires reading a live webpage, JavaScript-rendered content, or pages behind bot detection.',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'The full URL to visit (must include https://)',
          },
          format: {
            type: 'string',
            enum: ['markdown', 'text', 'html', 'readability'],
            description: 'Content format. Use markdown for LLM input (default). Use readability for article extraction.',
          },
          wait_for: {
            type: 'string',
            description: 'CSS selector to wait for before extracting content. Use for single-page apps or lazy-loaded content.',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'screenshot_url',
      description: 'Take a full-page screenshot of a URL and return a description of what was captured.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The URL to screenshot' },
          save_path: { type: 'string', description: 'Optional local path to save the screenshot file' },
        },
        required: ['url'],
      },
    },
  },
];
```

---

## Tool Handlers

```typescript
import { Browser, ScreenshotResponse } from '@testmuai/browser-cloud';
import fs from 'fs';

const client = new Browser();

export async function handleToolCall(
  toolName: string,
  args: Record<string, string>
): Promise<string> {
  if (toolName === 'browse_url') {
    try {
      const result = await client.scrape({
        url: args.url,
        format: (args.format as any) ?? 'markdown',
        waitFor: args.wait_for,
        delay: 2000,
      });
      return `# ${result.title}\nURL: ${result.url}\n\n${result.content.slice(0, 12000)}`;
    } catch (err) {
      return `Error browsing ${args.url}: ${String(err)}`;
    }
  }

  if (toolName === 'screenshot_url') {
    try {
      const result = (await client.screenshot({ url: args.url, fullPage: true })) as ScreenshotResponse;
      if (args.save_path) fs.writeFileSync(args.save_path, result.data);
      return `Screenshot captured: ${result.width}x${result.height}px${args.save_path ? `. Saved to: ${args.save_path}` : ''}`;
    } catch (err) {
      return `Error taking screenshot of ${args.url}: ${String(err)}`;
    }
  }

  return `Unknown tool: ${toolName}`;
}
```

---

## Agent Loop

```typescript
import OpenAI from 'openai';

const openai = new OpenAI();

export async function runBrowserAgent(userMessage: string): Promise<string> {
  const messages: OpenAI.ChatCompletionMessageParam[] = [
    {
      role: 'system',
      content: 'You are a research agent. Use browse_url to read any webpage and gather accurate, up-to-date information.',
    },
    { role: 'user', content: userMessage },
  ];

  while (true) {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages,
      tools: browserCloudTools,
      tool_choice: 'auto',
    });

    const choice = response.choices[0];
    messages.push(choice.message);

    if (choice.finish_reason === 'stop') {
      return choice.message.content ?? '';
    }

    if (choice.finish_reason === 'tool_calls') {
      const toolResults = await Promise.all(
        (choice.message.tool_calls ?? []).map(async (tc) => ({
          tool_call_id: tc.id,
          role: 'tool' as const,
          content: await handleToolCall(tc.function.name, JSON.parse(tc.function.arguments)),
        }))
      );
      messages.push(...toolResults);
    }
  }
}

// Usage
const answer = await runBrowserAgent(
  'What are the main features of TestMu AI Browser Cloud? Check their documentation.'
);
console.log(answer);
```

---

## Anthropic / Claude Tool Use Variant

```typescript
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

const claudeTools: Anthropic.Tool[] = [
  {
    name: 'browse_url',
    description: 'Visit a URL with a real cloud browser. Returns full page content as markdown.',
    input_schema: {
      type: 'object' as const,
      properties: {
        url: { type: 'string', description: 'URL to visit' },
        format: { type: 'string', enum: ['markdown', 'text', 'readability'], description: 'Content format' },
      },
      required: ['url'],
    },
  },
];

export async function runClaudeBrowserAgent(userMessage: string): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: userMessage }];

  while (true) {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      tools: claudeTools,
      messages,
    });

    if (response.stop_reason === 'end_turn') {
      return response.content.filter(b => b.type === 'text').map(b => (b as any).text).join('');
    }

    const toolUses = response.content.filter(b => b.type === 'tool_use') as Anthropic.ToolUseBlock[];
    messages.push({ role: 'assistant', content: response.content });

    const toolResults = await Promise.all(
      toolUses.map(async (tu) => ({
        type: 'tool_result' as const,
        tool_use_id: tu.id,
        content: await handleToolCall(tu.name, tu.input as Record<string, string>),
      }))
    );

    messages.push({ role: 'user', content: toolResults });
  }
}
```

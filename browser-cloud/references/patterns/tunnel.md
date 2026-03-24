# Pattern: Tunnel — Localhost and Internal Network Access

Use when the agent's browser task must reach URLs that are not publicly accessible: local dev servers, staging environments, corporate VPNs, or internal dashboards.

---

## Automatic Tunnel (recommended)

Set `tunnel: true` in the session config. SDK starts the tunnel automatically.

```typescript
import { Browser } from '@testmuai/browser-cloud';

const client = new Browser();

export async function testLocalApp(localUrl: string): Promise<{ success: boolean; content?: string; error?: string }> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    tunnel: true,
    tunnelName: 'agent-tunnel',
    timeout: 1800000,
    lambdatestOptions: {
      build: 'Local App Testing',
      name: `Test: ${localUrl}`,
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

    // This reaches YOUR localhost from the cloud browser
    await page.goto(localUrl, { waitUntil: 'networkidle2' });

    const content = await page.evaluate(() => document.body.innerText);
    await browser.close();
    return { success: true, content };
  } catch (err) {
    return { success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}
```

---

## Manual Tunnel (for shared tunnel across multiple sessions)

Start the tunnel once and reuse it across many sessions — more efficient for long-running agents:

```typescript
async function runWithSharedTunnel(tasks: string[]) {
  // Start tunnel once
  await client.tunnel.start({
    user: process.env.LT_USERNAME!,
    key: process.env.LT_ACCESS_KEY!,
    tunnelName: 'shared-agent-tunnel',
  });

  console.log('Tunnel active:', client.tunnel.getStatus()); // true

  try {
    const results = await Promise.all(tasks.map(task => runTask(task)));
    return results;
  } finally {
    await client.tunnel.stop();
    console.log('Tunnel stopped:', client.tunnel.getStatus()); // false
  }
}

async function runTask(url: string) {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    tunnel: true,
    tunnelName: 'shared-agent-tunnel',  // must match the started tunnel name
    lambdatestOptions: { ... },
  });
  // ...
}
```

---

## Tunnel Config Options

```typescript
await client.tunnel.start({
  user: process.env.LT_USERNAME!,
  key: process.env.LT_ACCESS_KEY!,
  tunnelName: 'my-tunnel',
  proxyHost: 'proxy.corp.internal',   // corporate proxy host
  proxyPort: '8080',                   // corporate proxy port
  proxyUser: process.env.PROXY_USER,  // proxy credentials
  proxyPass: process.env.PROXY_PASS,
  logFile: '/tmp/tunnel.log',          // log output
});
```

---

## Tunnel API

```typescript
await client.tunnel.start(config);   // start tunnel
await client.tunnel.stop();          // stop tunnel
client.tunnel.getStatus();           // returns true | false
```

---

## Common Use Cases

| Scenario | localUrl example |
|----------|-----------------|
| Local dev server | `http://localhost:3000` |
| Local API | `http://localhost:8080/api/health` |
| Staging (VPN) | `https://staging.internal.company.com` |
| Internal dashboard | `http://192.168.1.50:8080/dashboard` |
| Docker compose service | `http://localhost:5432` |

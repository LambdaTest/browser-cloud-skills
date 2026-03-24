# Pattern: Auth + Profile Persistence

Use when the agent must log in to a service and run on a schedule, in serverless functions, or across multiple invocations. Log in once — every subsequent run reuses the saved session.

---

## How It Works

1. First run: agent logs in normally → `browser.close()` auto-saves cookies to `.profiles/{profileId}.json`
2. All future runs: SDK loads the saved profile on connect → site sees agent as already logged in → login step skipped

Add `.profiles/` to `.gitignore`. Files contain session cookies in plain text.

---

## Pattern

```typescript
import { Browser } from '@testmuai/browser-cloud';

const client = new Browser();
const PROFILE_ID = 'myapp-agent-login';  // stable identifier for this credential set

export interface AuthenticatedTaskResult {
  success: boolean;
  data?: unknown;
  sessionViewerUrl?: string;
  error?: string;
}

export async function runAuthenticatedTask(taskUrl: string): Promise<AuthenticatedTaskResult> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    profileId: PROFILE_ID,    // auto-load saved cookies on connect, auto-save on close
    timeout: 1800000,
    stealthConfig: {
      humanizeInteractions: true,
      randomizeUserAgent: true,
    },
    lambdatestOptions: {
      build: 'Agent: Authenticated Session',
      name: `Task: ${taskUrl.slice(0, 60)}`,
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
    const page = (await browser.pages())[0];

    await page.goto(taskUrl, { waitUntil: 'networkidle2' });

    // Check if we're on a login page (first run only)
    const isLoginPage = await page.$('#login-form, [name="password"], [type="password"]');
    if (isLoginPage) {
      await performLogin(page);
    }

    // --- actual task work ---
    const data = await page.evaluate(() => ({
      title: document.title,
      content: document.body.innerText.slice(0, 3000),
    }));

    await browser.close();  // ← profile auto-saved here with current cookies
    return { success: true, data, sessionViewerUrl: session.sessionViewerUrl };
  } catch (err) {
    return { success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}

async function performLogin(page: any) {
  await page.type('#email', process.env.APP_EMAIL!);
  await page.type('#password', process.env.APP_PASSWORD!);
  await page.click('#login-button');
  await page.waitForNavigation({ waitUntil: 'networkidle2' });
  console.log('Login completed — profile will be saved on browser.close()');
}
```

---

## Manual Profile Management

For cases where you need explicit control:

```typescript
// Save profile manually (e.g. after a complex OAuth flow)
await client.profiles.saveProfile(PROFILE_ID, page, { note: 'post-OAuth' });

// Load into a different page
await client.profiles.loadProfile(PROFILE_ID, page);

// List all saved profiles
const profiles = await client.profiles.listProfiles();
console.log(profiles);

// Delete (force re-login on next run)
await client.profiles.deleteProfile(PROFILE_ID);

// Custom save directory (useful for CI/CD)
client.profiles.setConfig({ profilesDir: '/tmp/agent-profiles' });
```

---

## Context Transfer (same script run, different sessions)

When two sessions in the same script need to share auth state:

```typescript
// Session 1: Login
const session1 = await client.sessions.create({ adapter: 'puppeteer', ... });
const browser1 = await client.puppeteer.connect(session1);
const page1 = (await browser1.pages())[0];

await page1.goto('https://app.example.com/login');
await page1.type('#email', process.env.APP_EMAIL!);
await page1.type('#password', process.env.APP_PASSWORD!);
await page1.click('#login');
await page1.waitForNavigation();

const authContext = await client.context.getContext(page1);  // capture all cookies + storage
await browser1.close();
await client.sessions.release(session1.id);

// Session 2: Already authenticated
const session2 = await client.sessions.create({ adapter: 'puppeteer', ... });
const browser2 = await client.puppeteer.connect(session2);
const page2 = (await browser2.pages())[0];

await client.context.setContext(page2, authContext);  // inject auth state
await page2.goto('https://app.example.com/dashboard'); // lands directly on dashboard
```

---

## Environment Variables for Auth Credentials

```
# .env
LT_USERNAME=your_testmuai_username
LT_ACCESS_KEY=your_testmuai_access_key
APP_EMAIL=agent-user@yourapp.com
APP_PASSWORD=your_app_password
```

Never store app credentials in profileId or code. Always use env vars.

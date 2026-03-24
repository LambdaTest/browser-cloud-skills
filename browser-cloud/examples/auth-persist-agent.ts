// auth-persist-agent.ts
// Agent that logs in on first run, reuses the session on all subsequent runs.
// Profile is saved to .profiles/myapp-login.json after first login.
// Run from repo root: npm run example:auth
// Or: npx ts-node browser-cloud/examples/auth-persist-agent.ts

import { Browser } from '@testmuai/browser-cloud';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Browser();
const PROFILE_ID = 'myapp-login';

export interface DashboardData {
  title: string;
  content: string;
  sessionViewerUrl?: string;
  loginRequired: boolean;
  success: boolean;
  error?: string;
}

export async function fetchDashboard(dashboardUrl: string): Promise<DashboardData> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    profileId: PROFILE_ID,       // loads saved cookies on connect, saves on browser.close()
    timeout: 1800000,
    stealthConfig: {
      humanizeInteractions: true,  // important for login flows
      randomizeUserAgent: true,
    },
    lambdatestOptions: {
      build: 'Auth Persist Agent',
      name: `Dashboard: ${dashboardUrl.slice(0, 50)}`,
      'LT:Options': {
        username: process.env.LT_USERNAME!,
        accessKey: process.env.LT_ACCESS_KEY!,
        video: true,
        console: true,
      },
    },
  });

  let loginRequired = false;

  try {
    const browser = await client.puppeteer.connect(session);
    const page = (await browser.pages())[0];

    await page.goto(dashboardUrl, { waitUntil: 'networkidle2' });

    // Check if we landed on a login page
    const passwordField = await page.$('input[type="password"]');
    if (passwordField) {
      loginRequired = true;
      console.log('No saved session — performing login...');

      await page.type('input[type="email"], input[name="email"], #email', process.env.APP_EMAIL!);
      await page.type('input[type="password"]', process.env.APP_PASSWORD!);
      await page.click('button[type="submit"], input[type="submit"], #login-btn');
      await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 });

      console.log('Login successful. Profile will be saved on browser.close().');

      // Navigate to the actual dashboard after login
      await page.goto(dashboardUrl, { waitUntil: 'networkidle2' });
    } else {
      console.log('Session restored from profile — no login required.');
    }

    const data = await page.evaluate(() => ({
      title: document.title,
      content: document.body.innerText.slice(0, 5000),
    }));

    await browser.close();  // ← profile auto-saved here

    return {
      ...data,
      sessionViewerUrl: session.sessionViewerUrl,
      loginRequired,
      success: true,
    };
  } catch (err) {
    return {
      title: '', content: '', loginRequired,
      success: false, error: String(err),
    };
  } finally {
    await client.sessions.release(session.id);
  }
}

// Demo
async function main() {
  // Replace with your actual app URL
  const result = await fetchDashboard('https://app.example.com/dashboard');

  if (result.success) {
    console.log(`Title: ${result.title}`);
    console.log(`Login required this run: ${result.loginRequired}`);
    console.log(`Content preview: ${result.content.slice(0, 300)}`);
    if (result.sessionViewerUrl) console.log(`Session: ${result.sessionViewerUrl}`);
  } else {
    console.error(`Failed: ${result.error}`);
  }
}

main().catch(console.error);

// form-fill-agent.ts
// Agent that navigates to a page, fills a form and extracts the result.
// Demonstrates human-paced input (humanizeInteractions) on a public demo login form.
// Run from repo root: npm run example:form

import { Browser } from '@testmuai/browser-cloud';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Browser();

export interface FormFillResult {
  success: boolean;
  submittedUrl?: string;
  resultTitle?: string;
  resultContent?: string;
  sessionViewerUrl?: string;
  error?: string;
}

export interface FormField {
  selector: string;
  value: string;
  type?: 'text' | 'select' | 'checkbox' | 'radio';
}

export async function fillAndSubmitForm(
  formUrl: string,
  fields: FormField[],
  submitSelector: string,
  waitForSelector?: string
): Promise<FormFillResult> {
  const session = await client.sessions.create({
    adapter: 'playwright',         // Playwright for better form support (fill + auto-wait)
    timeout: 1800000,
    stealthConfig: {
      humanizeInteractions: true,  // critical — randomizes click/type timing
      randomizeUserAgent: true,
      randomizeViewport: true,
    },
    lambdatestOptions: {
      build: 'Form Fill Agent',
      name: `Form: ${formUrl.slice(0, 60)}`,
      'LT:Options': {
        username: process.env.LT_USERNAME!,
        accessKey: process.env.LT_ACCESS_KEY!,
        video: true,     // always record form fills for debugging
        console: true,
      },
    },
  });

  try {
    const { browser, page } = await client.playwright.connect(session);

    await page.goto(formUrl, { waitUntil: 'networkidle' });

    // Fill each field
    for (const field of fields) {
      await page.waitForSelector(field.selector, { timeout: 10000 });

      if (field.type === 'select') {
        await page.selectOption(field.selector, field.value);
      } else if (field.type === 'checkbox') {
        const checked = await page.isChecked(field.selector);
        if (field.value === 'true' && !checked) await page.check(field.selector);
        if (field.value === 'false' && checked) await page.uncheck(field.selector);
      } else {
        // fill() clears existing content before typing — better than type() for modern forms
        await page.fill(field.selector, field.value);
      }
    }

    // Click submit and wait for navigation or result element
    await Promise.all([
      waitForSelector
        ? page.waitForSelector(waitForSelector, { timeout: 15000 })
        : page.waitForLoadState('networkidle'),
      page.click(submitSelector),
    ]);

    const result = await page.evaluate(() => ({
      title: document.title,
      url: location.href,
      content: document.body.innerText.slice(0, 3000),
    }));

    await browser.close();

    return {
      success: true,
      submittedUrl: result.url,
      resultTitle: result.title,
      resultContent: result.content,
      sessionViewerUrl: session.sessionViewerUrl,
    };
  } catch (err) {
    return { success: false, error: String(err), sessionViewerUrl: session.sessionViewerUrl };
  } finally {
    await client.sessions.release(session.id);
  }
}

// Demo — the public practice login form at the-internet.herokuapp.com; these are its published demo credentials, not real ones
async function main() {
  const result = await fillAndSubmitForm(
    'https://the-internet.herokuapp.com/login',
    [
      { selector: '#username', value: 'tomsmith', type: 'text' },
      { selector: '#password', value: 'SuperSecretPassword!', type: 'text' },
    ],
    'button[type="submit"]',
    '.flash.success'   // wait for success message element
  );

  if (result.success) {
    console.log('Form submitted successfully');
    console.log(`Result page: ${result.submittedUrl}`);
    console.log(`Title: ${result.resultTitle}`);
    console.log(`Content: ${result.resultContent?.slice(0, 300)}`);
    if (result.sessionViewerUrl) console.log(`Watch session: ${result.sessionViewerUrl}`);
  } else {
    console.error(`Form fill failed: ${result.error}`);
    if (result.sessionViewerUrl) console.log(`Debug session: ${result.sessionViewerUrl}`);
  }
}

main().catch(console.error);

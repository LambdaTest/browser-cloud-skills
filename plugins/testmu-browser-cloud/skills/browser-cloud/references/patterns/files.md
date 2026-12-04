# Pattern: File Upload and Download

Use when the agent must upload local documents to a cloud browser (e.g. fill a form that requires a file attachment), or download files generated inside the cloud browser (reports, exports, receipts).

---

## Upload a File to the Cloud Browser

```typescript
import fs from 'fs';
import { Browser } from '@testmuai/browser-cloud';

const client = new Browser();

export async function uploadFileToForm(
  formUrl: string,
  localFilePath: string,
  fileInputSelector: string
): Promise<{ success: boolean; error?: string }> {
  const session = await client.sessions.create({
    adapter: 'puppeteer',
    timeout: 900000,
    lambdatestOptions: {
      build: 'Agent: File Upload',
      name: `Upload: ${localFilePath}`,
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

    await page.goto(formUrl, { waitUntil: 'networkidle2' });

    // Upload: buffer is Base64-encoded, sent via page.evaluate(), decoded in browser
    const fileBuffer = fs.readFileSync(localFilePath);
    const fileName = localFilePath.split('/').pop()!;
    await client.files.uploadToSession(session.id, fileBuffer, fileName);

    // Attach to file input element
    const fileInput = await page.$(fileInputSelector);
    await fileInput?.uploadFile(localFilePath);

    // Submit form
    await page.click('#submit-button');
    await page.waitForNavigation();

    await browser.close();
    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}
```

---

## Download a File from the Cloud Browser

```typescript
export async function downloadFileFromUrl(
  pageUrl: string,
  fileUrl: string,
  saveToPath: string
): Promise<{ success: boolean; error?: string }> {
  const session = await client.sessions.create({ adapter: 'puppeteer', ... });

  try {
    const browser = await client.puppeteer.connect(session);
    const page = (await browser.pages())[0];
    await page.goto(pageUrl);

    // Download by URL — cloud browser fetches, returns as Buffer
    const fileData = await client.files.downloadFromSession(session.id, fileUrl);
    fs.writeFileSync(saveToPath, fileData);

    await browser.close();
    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  } finally {
    await client.sessions.release(session.id);
  }
}
```

---

## Session-Scoped File API (full control)

```typescript
// List all files in session
const files = await client.sessions.files.list(session.id);

// Download specific file by path
const data = await client.sessions.files.download(session.id, '/path/to/file.csv');
fs.writeFileSync('output.csv', data);

// Download all session files as zip
const archive = await client.sessions.files.downloadArchive(session.id);
fs.writeFileSync('session-files.zip', archive);

// Delete a specific file
await client.sessions.files.delete(session.id, '/path/to/file.csv');

// Delete all files
await client.sessions.files.deleteAll(session.id);
```

---

## FileInfo Object

```typescript
interface FileInfo {
  path: string;
  name: string;
  size: number;       // bytes
  createdAt: string;  // ISO timestamp
  mimeType?: string;
}
```

Files are stored locally in `.files/{sessionId}/` during the session.

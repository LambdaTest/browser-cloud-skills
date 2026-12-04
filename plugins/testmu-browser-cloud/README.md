# TestMu AI Browser Cloud

This plugin adds one skill, `browser-cloud`. Ask Claude for a browser task for your AI agent, and Claude writes TypeScript that runs it in a TestMu AI (formerly LambdaTest) cloud browser through the [`@testmuai/browser-cloud`](https://www.npmjs.com/package/@testmuai/browser-cloud) SDK, with Puppeteer, Playwright or Selenium. Claude can wrap the task as a LangChain, CrewAI, OpenAI or Anthropic tool, or as a plain exported function.

It is skills only: no hooks, no MCP server, and nothing runs when you install it.

## What you can ask

| Ask Claude                                                                                       | What Claude writes                                                                         |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| "Write a function my agent can call to read a web page as markdown with TestMu AI Browser Cloud" | A typed, exported scrape function that releases its session in a `finally` block           |
| "Give my LangChain agent a tool that takes a screenshot of a page in a cloud browser"            | A LangChain `Tool` around a cloud browser session                                          |
| "Our nightly agent logs in to our staging dashboard; keep the login between runs"                | A session that saves and restores the login cookies as a named profile                     |
| "Let my agent check our app on localhost:3000 from a cloud browser"                              | A session with the TestMu AI tunnel turned on, so the cloud browser can reach your machine |
| "Read these five pages of our docs site in parallel"                                             | Parallel sessions with a shutdown handler that releases every session                      |

## Install

In Claude Code:

```
/plugin marketplace add LambdaTest/browser-cloud-skills
/plugin install testmu-browser-cloud@browser-cloud-skills
```

In Codex, or the ChatGPT desktop app, install **TestMu AI Browser Cloud** from the plugin directory once it is listed, or add this repository as a marketplace:

```
codex plugin marketplace add LambdaTest/browser-cloud-skills
codex plugin add testmu-browser-cloud@browser-cloud-skills
```

The skill reads your project and writes files on your machine, so in ChatGPT it works only in the desktop app (the listing shows **Desktop only**).

## What it runs

The plugin itself runs nothing. The skill tells Claude to:

- read your project's `package.json` to see whether `@testmuai/browser-cloud` is installed;
- if it is missing, show you the install command (`npm install @testmuai/browser-cloud`, or the pnpm or yarn equivalent) and run it only after you agree;
- write TypeScript files in your project.

Claude runs the code it writes only when you ask it to.

## What the code sends, and where

When you run the code Claude writes:

- **TestMu AI.** It sends your `LT_USERNAME` and `LT_ACCESS_KEY`, read from environment variables, to TestMu AI to start each cloud browser session. The cloud browser loads the URLs your code gives it. With the settings Claude uses by default, TestMu AI records a video and the console log of each session, and network logs too if the code turns them on. They appear in your TestMu AI automation dashboard. Pages the browser opens, including pages behind a login, can appear in those recordings. Ask Claude to turn `video` or `console` off if you don't want them.
- **Your local network, with the tunnel.** With `tunnel: true`, the SDK starts the TestMu AI tunnel, which lets the cloud browser reach URLs on your machine or network, such as `localhost`.
- **Files.** Uploads send the files your code names to the cloud browser; downloads copy files from it to your machine.
- **Your model provider.** The LangChain, OpenAI, Anthropic and CrewAI examples send page content to the model provider you configure, using that provider's API key.

Quick actions (`client.scrape`, `client.screenshot` and `client.pdf`) called without a `sessionId` don't use the cloud: they launch a headless Chrome on the machine that runs the code, which needs Chrome installed. Claude says which of the two the code it writes does.

What TestMu AI does with this data is covered by its [privacy policy](https://www.testmuai.com/legal/privacy/).

## What it writes on your machine

- The TypeScript files Claude writes in your project.
- Login profiles: a session with a `profileId` saves that site's cookies to `.profiles/` in your project, so later runs skip the login. Keep that folder out of version control.
- Downloads: files your code downloads from the cloud browser go to `downloads/` in your project unless the code sets another folder.

## Use it responsibly

Automate only sites you own or have permission to automate, and follow each site's terms. The skill doesn't write code that solves CAPTCHAs or gets around a site's bot protection, access controls or rate limits.

## Requirements

- Node.js 18 or newer.
- A TestMu AI account. Your username and access key are under **Account Settings** on [testmuai.com](https://www.testmuai.com/); set them as `LT_USERNAME` and `LT_ACCESS_KEY`.
- Cloud browser sessions count toward your TestMu AI plan. The code Claude writes releases each session when the task ends.

## Support

Report problems at [github.com/LambdaTest/browser-cloud-skills/issues](https://github.com/LambdaTest/browser-cloud-skills/issues) or email [support@testmuai.com](mailto:support@testmuai.com).

## License

MIT. See [LICENSE](LICENSE).

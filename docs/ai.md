---
title: AI tools
description: Give AI assistants and coding agents accurate context about bunqueue dashboard with llms.txt, a Markdown copy of every page, and the Bunqueue MCP server.
---

# AI tools

These docs are written for people and for AI tools. Point your assistant at the files on this page instead of letting it guess from old answers.

## What you can do

| Task | How |
| --- | --- |
| Give an assistant every page | Send it [`llms-full.txt`](https://egeominotti.github.io/bunqueue-dashboard/docs/llms-full.txt): the whole manual in one Markdown file. |
| Let it pick the pages it needs | Send it [`llms.txt`](https://egeominotti.github.io/bunqueue-dashboard/docs/llms.txt): one line per page with a link to its Markdown copy. |
| Share one page | Click **Copy page** at the top of any page, or add `.md` to its address, such as `/quickstart.md`. |
| Ask about the page you are reading | Open the menu next to **Copy page** and choose **Open in Claude** or **Open in ChatGPT**. |
| Let an agent operate Bunqueue | Connect the Bunqueue MCP server to Claude, Cursor, or any MCP client. See [MCP](/guide/mcp). |
| Change this project with a coding agent | Agents read [`AGENTS.md`](https://github.com/egeominotti/bunqueue-dashboard/blob/main/AGENTS.md) at the root of the repository first. |

## Files for AI tools

| File | Contents |
| --- | --- |
| `/llms.txt` | The site index: a summary of the dashboard, then every page with a one-line description |
| `/llms-full.txt` | Every page in one Markdown file |
| `/<page>.md` | One page as Markdown. `/deploy/` becomes `/deploy.md`. |
| `/sitemap.xml` | Every page address with the date it last changed |

All of them live under `https://egeominotti.github.io/bunqueue-dashboard/docs/`.

## Prompts that work

Copy one, then replace the question.

```text
Read https://egeominotti.github.io/bunqueue-dashboard/docs/llms.txt, open the pages
you need, and tell me how to run bunqueue dashboard behind nginx with a token.
```

```text
Using https://egeominotti.github.io/bunqueue-dashboard/docs/troubleshooting.md,
explain this error and how to fix it: 403 Host not allowed
```

## Limits

- **Built from the same source.** The Markdown copies are generated from the pages at every docs release, so they always match the site.
- **Copy page needs the clipboard.** If the browser blocks clipboard access, choose **View as Markdown** and copy from there.
- **Answers can still be wrong.** An assistant can misread a page. Check commands against [Configuration](/configuration) before you run them in production.

## Related

- [MCP](/guide/mcp): connect AI clients to Bunqueue itself.
- [Configuration](/configuration): every flag and environment variable an agent may suggest.
- [Known issues](/known-issues): actions that stay disabled, so an agent does not promise them.

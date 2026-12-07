# docs/AGENTS.md

Rules for editing `README.md` and the VitePress documentation under `docs/`.

The reader is a developer or operator with a task in mind and little time. Every page answers, in this order: what is this, how do I do the common thing, what are the exact details, what will not work.

## Writing rules

- Lead with the action or the answer. No warm-up sentences, no summaries of what the page is about to say.
- One idea per sentence, at most about 25 words. Second person, present tense, active voice.
- Use a table for three or more parallel items. A table cell holds at most two short sentences.
- Use numbered steps for anything done in order. At most six steps; each step is one action.
- Put identifiers, paths, flags and values in backticks. Write UI labels in bold, exactly as on screen.
- Every limit states its reason in one sentence. Never imply a disabled action is enabled.
- Prefer one short, copy-paste example over a description of it.
- Never state a fact that is not in the code or in Bunqueue's behavior. When unsure, check `src/`, `agent/`, `scripts/` or `docker/`.
- Zero em dashes, zero en dashes, zero filler words (`simply`, `just`, `easily`, `powerful`, `seamless`, `robust`, `comprehensive`, `leverage`).
- Zero hardcoded version numbers (Bun, Bunqueue, dashboard releases, Docker base tags, dependency patch versions). Point to `.bun-version`, `package.json`, `:latest` or GitHub Releases.
- Link to a page by its sidebar name. Never write "click here" or "see below".
- At most one `::: warning` or `::: danger` block per page, for the thing that can lose data or expose a service. Use `::: tip` sparingly and `::: details` for long reference material.

## Page templates

Keep the section names and their order. Leave out a section only when it would be empty.

### Screen guide (`docs/guide/*.md`)

One page per dashboard screen. Aim for 40 to 90 lines.

```md
---
title: Queues
description: One sentence under 160 characters that starts with a verb.
---

# Queues

One or two sentences: what the screen is for and when you open it.

**Route:** `/queues` · **Needs:** Bunqueue HTTP API · **Keys:** `/` filter, `r` refresh

![Queues screen with live counts and a load bar for each queue](../screenshots/queues.png)

## What you can do

| Task | How |
| --- | --- |

## What you see

Tables for panels, columns and fields that need explaining.

## API calls

| Action | Request |
| --- | --- |

## Limits

- **Short label.** What does not work or is capped, and why.

## Related

- [Page](/guide/page): why you would go there next.
```

- **Needs** is `Bunqueue HTTP API`, `Control agent`, or both.
- **What you can do** comes first: tasks in the order people do them. Use `###` subsections with numbered steps only for tasks that take more than one action.
- **API calls** lists every request the screen makes, with the polling interval when it polls.
- **Limits** covers disabled actions, caps, and anything that can surprise the reader.
- **Related** has at most four links.

### How-to and deployment pages

Goal sentence, then `## Before you start` (only real prerequisites), numbered `## Steps` with copy-paste commands, `## Check that it works` (the command or screen that proves it), `## Configuration` (table), `## Limits`, `## Related`.

### Reference pages

One sentence that says what the reference covers, then tables and diagrams. No narrative. Keep every row of every existing contract table: these pages are the verified record of how the dashboard talks to Bunqueue.

## VitePress contracts (enforced by `bun run harness` and `bun run test:e2e:docs`)

- Plain YAML frontmatter (`title`, `description`) only; no executable YAML tags (`test/docs-frontmatter-policy.test.ts`). A `description` must not contain a colon followed by a space: unquoted YAML reads it as a new key and the build fails.
- Keep all clean URLs intact (> 40 pages). `AGENTS.md`, `README.md`, and `superpowers/**` are excluded from published docs and `llms.txt`.
- `docs/architecture.md` and `docs/guide/fleet.md` must each keep exactly 1 Mermaid diagram (`e2e/docs/mermaid.docs.ts`).
- `docs/guide/bulk-add.md` H1 must stay `# Bulk Add Jobs` and `docs/guide/database.md` H1 must stay `# Database` (`e2e/docs/navigation.docs.ts`). The sidebar must keep a link named exactly `Database`.
- Every page needs one visible `h1` and must not overflow horizontally at 390px. Keep wide tables to four columns or fewer.
- Keep `docs/.vitepress/theme/index.ts` View Transitions wrapper forwarding all router args and skipping `initialLoad`.
- Global Vue theme helpers available in Markdown: `<CopyCommand command="..." />` and `<DocCards :items="[...]" :columns="2" />`.

## Site design (`docs/.vitepress/`)

- The theme lives in `theme/styles/`: `tokens.css` (palette and fonts), `base.css` (navigation, sidebar, outline), `doc.css` (reading surface), `components.css`, and `home.css`. Colors come from the dashboard's own themes: Cyber in dark mode, Light in light mode. Change a color in `tokens.css`, never in a page.
- Text is Inter; code and anything that mirrors the app's terminal views is JetBrains Mono. Both are the dashboard's own fonts, self-hosted. Do not add a font package.
- The sidebar lists the screens in the same groups and order as the app's sidebar (`src/components/layout/Sidebar.tsx`). Add a page to `themeConfig.ts` when you add its file.
- `markdown.ts` renders a guide's `**Route:** ... · **Needs:** ... · **Keys:** ...` line as a status bar and wraps every table in a scrolling frame. Keep that line a plain sentence in the source.
- Every page shows a breadcrumb and a **Copy page** menu (`theme/PageHeader.vue`) that serves the page's Markdown copy to AI tools.
- `seo.ts` adds the canonical URL, social tags, and the schema.org graph; the llms plugin adds each page's Markdown alternate link. The home page's `## Questions` section is also published as `FAQPage` data: keep each question a `###` heading followed by its answer.
- `llms.ts` writes `llms.txt`, `llms-full.txt`, and a Markdown copy of each page. Update its summary when a default, a command, or a disabled action changes.

## Screenshots

- Screenshots are real captures of the dashboard in demo mode, so they show the bundled sample data and never a real broker. Never add a hand-made mockup or a capture of a private broker.
- Regenerate them after any visible UI change: run `bun start`, then `bun run docs:screenshots`. It rewrites `docs/screenshots/*.png` (Cyber theme), `docs/screenshots/light/*.png` (the home gallery's Light variants), `docs/public/og.png`, and `docs/public/apple-touch-icon.png`.
- To capture only some screens, name them: `bun scripts/docs-screenshots.ts http://localhost:5273 audit,alerts`.
- To add a screen, add its name and route to `SCREENS` in `scripts/docs-screenshots.ts`, then reference `../screenshots/<name>.png` with an alt text that says what the screen shows.

## Verification

```bash
bun run harness          # Fast checks for dashes, versions, Mermaid, and H1 contracts
bun run docs:build       # Dead-link check + SSR + llms.txt + sitemap
bun run test:e2e:docs    # Playwright checks on every URL at 1440px and 390px
```

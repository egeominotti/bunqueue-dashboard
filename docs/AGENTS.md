# docs/AGENTS.md

Rules for editing `README.md` and VitePress documentation under `docs/`.

## Writing style

- Write direct, human engineering English. Short paragraphs, scannable tables, minimal copy-paste examples (keep code blocks short and essential).
- Zero em dashes, zero en dashes, and zero AI marketing cliches anywhere in docs or VitePress config.
- Zero hardcoded version numbers (Bun, Bunqueue, dashboard releases, Docker base tags, or dependency patch versions). Point to `.bun-version`, `package.json`, `:latest`, or GitHub Releases instead.
- Stay honest about active fail-closed limits (never imply disabled mutations are enabled).

## VitePress contracts (enforced by `bun run harness` and `bun run test:e2e:docs`)

- Plain YAML frontmatter (`title`, `description`) only; no executable YAML tags (`test/docs-frontmatter-policy.test.ts`).
- Keep all clean URLs intact (> 40 pages). `AGENTS.md`, `README.md`, and `superpowers/**` are excluded from published docs and `llms.txt`.
- `docs/architecture.md` and `docs/guide/fleet.md` must each keep exact 1 Mermaid diagram (`e2e/docs/mermaid.docs.ts`).
- `docs/guide/bulk-add.md` H1 must stay `# Bulk Add Jobs` and `docs/guide/database.md` H1 must stay `# Database` (`e2e/docs/navigation.docs.ts`).
- Keep `docs/.vitepress/theme/index.ts` View Transitions wrapper forwarding all router args and skipping `initialLoad`.
- Global Vue theme helpers available in Markdown: `<CopyCommand command="..." />` and `<DocCards :items="[...]" :columns="2" />`.

## Verification

```bash
bun run harness          # Fast checks for dashes, versions, Mermaid, and H1 contracts
bun run docs:build       # Dead-link check + SSR + llms.txt + sitemap
bun run test:e2e:docs    # Playwright checks on every URL at 1440px and 390px
```

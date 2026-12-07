import type { MarkdownRenderer } from 'vitepress';

/**
 * Markdown rendering tweaks for the docs:
 * - Mermaid fences render through the <Mermaid> client component.
 * - Every table sits in a scrolling frame, so wide tables never widen the page.
 * - The screen facts line of a guide (`**Route:** ... · **Needs:** ... · **Keys:** ...`)
 *   renders as a status bar with one cell per fact. The Markdown source, and so the
 *   Markdown copy that AI tools read, stays a plain sentence.
 */
export function configureMarkdown(md: MarkdownRenderer): void {
  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    if (tokens[index].info.trim() === 'mermaid') {
      return `<Mermaid encoded="${encodeURIComponent(tokens[index].content)}" />`;
    }
    return fence(tokens, index, options, env, self);
  };

  md.renderer.rules.table_open = () => '<div class="bq-table"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';

  md.core.ruler.push('bq_screen_meta', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length - 2; i++) {
      const open = tokens[i];
      const inline = tokens[i + 1];
      if (open.type !== 'paragraph_open' || inline.type !== 'inline') continue;
      if (!/^\*\*Routes?:\*\*/.test(inline.content)) continue;

      open.attrJoin('class', 'bq-meta');
      const children: typeof inline.children = [];
      for (const segment of inline.content.split(' · ')) {
        const parsed = md.parseInline(segment.trim(), state.env)[0]?.children ?? [];
        // The label renders above its value, so it drops the colon: "Route:" becomes "Route".
        const label = parsed[parsed.findIndex((token) => token.type === 'strong_open') + 1];
        if (label?.type === 'text') label.content = label.content.replace(/:$/, '');
        const start = new state.Token('html_inline', '', 0);
        start.content = '<span class="bq-meta-cell">';
        const end = new state.Token('html_inline', '', 0);
        end.content = '</span>';
        children.push(start, ...parsed, end);
      }
      inline.children = children;
    }
  });
}

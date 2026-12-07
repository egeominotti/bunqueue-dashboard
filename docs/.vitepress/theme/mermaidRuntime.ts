type Mermaid = (typeof import('mermaid'))['default'];

let runtime: Promise<Mermaid> | undefined;

/** Diagram colors from the docs palette (see styles/tokens.css), one set per color scheme. */
function themeVariables(dark: boolean) {
  const c = dark
    ? { bg: '#0b1018', node: '#111827', ink: '#e6edf7', ink2: '#b4c0d2', rule: '#2f3e57', accent: '#22d3ee', line: '#8597b2' }
    : { bg: '#f6f8fb', node: '#ffffff', ink: '#0f172a', ink2: '#3a4a62', rule: '#c5d0de', accent: '#0c6a85', line: '#56657d' };
  return {
    darkMode: dark,
    background: c.bg,
    primaryColor: c.node,
    primaryTextColor: c.ink,
    primaryBorderColor: c.accent,
    secondaryColor: c.node,
    secondaryTextColor: c.ink2,
    secondaryBorderColor: c.rule,
    tertiaryColor: c.bg,
    tertiaryTextColor: c.ink2,
    tertiaryBorderColor: c.rule,
    lineColor: c.line,
    textColor: c.ink,
    mainBkg: c.node,
    nodeBorder: c.accent,
    clusterBkg: c.bg,
    clusterBorder: c.rule,
    edgeLabelBackground: c.bg,
    fontFamily: 'IBM Plex Sans Variable, ui-sans-serif, system-ui, sans-serif',
  };
}

/** Import only in the browser: Mermaid's DOM dependencies must never run during SSR. */
export async function loadMermaid(dark: boolean): Promise<Mermaid> {
  const mermaid = await (runtime ??= import('mermaid').then((module) => module.default));
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: themeVariables(dark),
  });
  return mermaid;
}

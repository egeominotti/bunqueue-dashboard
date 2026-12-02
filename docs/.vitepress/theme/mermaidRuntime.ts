let runtime: Promise<typeof import('mermaid')['default']> | undefined;

/** Import only in the browser: Mermaid's DOM dependencies must never run during SSR. */
export function loadMermaid() {
  return (runtime ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        darkMode: true,
        background: '#0e0e12',
        primaryColor: '#18181f',
        primaryTextColor: '#f4f4f5',
        primaryBorderColor: '#ec4899',
        secondaryColor: '#14141a',
        secondaryTextColor: '#e4e4e7',
        secondaryBorderColor: '#3f3f46',
        tertiaryColor: '#111116',
        tertiaryTextColor: '#e4e4e7',
        tertiaryBorderColor: '#3f3f46',
        lineColor: '#f472b6',
        textColor: '#f4f4f5',
        mainBkg: '#18181f',
        nodeBorder: '#ec4899',
        clusterBkg: '#111116',
        clusterBorder: '#3f3f46',
        edgeLabelBackground: '#0e0e12',
        fontFamily: 'Inter Variable, ui-sans-serif, system-ui, sans-serif',
      },
    });
    return mermaid;
  }));
}

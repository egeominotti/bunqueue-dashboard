import type { EnhanceAppContext } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import CopyCommand from './CopyCommand.vue';
import DocCards from './DocCards.vue';
import Mermaid from './Mermaid.vue';
// Self-host the same variable fonts the app uses (Inter for text, JetBrains Mono
// for code) so the docs match the product, render identically offline, and never
// depend on a font CDN. custom.css wires them into VitePress's font tokens.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './custom.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app, router }: EnhanceAppContext) {
    app.component('Mermaid', Mermaid);
    app.component('CopyCommand', CopyCommand);
    app.component('DocCards', DocCards);

    // View Transitions API: wrap every in-app navigation so page swaps
    // cross-fade instead of hard-cutting. Progressive enhancement: browsers
    // without startViewTransition (or users who prefer reduced motion) just
    // navigate normally. Defensive: guard against overlapping transitions and
    // swallow the browser's abort rejections so nothing hits the console.
    if (typeof window !== 'undefined' && 'startViewTransition' in document) {
      const original = router.go.bind(router);
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      let transitioning = false;
      router.go = (...args: Parameters<typeof original>) => {
        if (args[1]?.initialLoad || transitioning || reduceMotion?.matches) return original(...args);
        transitioning = true;
        return new Promise<void>((resolve) => {
          const done = () => {
            transitioning = false;
            resolve();
          };
          try {
            const t = document.startViewTransition(() => original(...args));
            t.updateCallbackDone.then(done, done);
            t.finished.catch(() => {});
            t.ready.catch(() => {});
          } catch {
            void original(...args).then(done, done);
          }
        });
      };
    }
  },
};

import type { EnhanceAppContext, Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import CopyCommand from './CopyCommand.vue';
import DocCards from './DocCards.vue';
import Layout from './Layout.vue';
import Mermaid from './Mermaid.vue';
import ScreenGallery from './ScreenGallery.vue';
// Self-hosted variable fonts, the same two as the dashboard: Inter for reading, JetBrains Mono for code and
// for anything that mirrors the dashboard's terminal views. No font CDN, works offline.
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/base.css';
import './styles/doc.css';
import './styles/components.css';
import './styles/home.css';

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app, router }: EnhanceAppContext) {
    app.component('Mermaid', Mermaid);
    app.component('CopyCommand', CopyCommand);
    app.component('DocCards', DocCards);
    app.component('ScreenGallery', ScreenGallery);

    // Cross-fade page swaps with the View Transitions API where the browser has it
    // and the reader has not asked for reduced motion. Overlapping navigations fall
    // back to a plain swap, and aborted transitions never reach the console.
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
} satisfies Theme;

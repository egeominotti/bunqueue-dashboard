<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';
import type { DefaultTheme } from 'vitepress';
import { SITE, markdownPath, pagePath } from '../site';
import { copyText } from './clipboard';

const { page, theme } = useData<DefaultTheme.Config>();
const route = useRoute();

const path = computed(() => pagePath(page.value.relativePath));
const mdHref = computed(() => withBase(markdownPath(page.value.relativePath)));
const mdUrl = computed(() => `${SITE}${markdownPath(page.value.relativePath)}`);
const prompt = computed(
  () => `Read ${mdUrl.value} and help me with this part of bunqueue dashboard.`
);
const claudeHref = computed(() => `https://claude.ai/new?q=${encodeURIComponent(prompt.value)}`);
const chatgptHref = computed(() => `https://chatgpt.com/?q=${encodeURIComponent(prompt.value)}`);

/** The sidebar group that holds this page, shown as its breadcrumb. */
const section = computed(() => {
  const groups = (Array.isArray(theme.value.sidebar) ? theme.value.sidebar : []) as DefaultTheme.SidebarItem[];
  return groups.find((group) => group.items?.some((item) => item.link === path.value))?.text;
});

const state = ref<'idle' | 'copied' | 'failed'>('idle');
let timer: ReturnType<typeof setTimeout> | undefined;

async function copyPage() {
  let ok = false;
  try {
    const response = await fetch(mdHref.value);
    if (response.ok) ok = await copyText(await response.text());
  } catch {
    ok = false;
  }
  state.value = ok ? 'copied' : 'failed';
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.value = 'idle';
  }, 2000);
}

const open = ref(false);
const root = ref<HTMLElement>();
const toggle = ref<HTMLButtonElement>();

function close(focusToggle = false) {
  open.value = false;
  if (focusToggle) toggle.value?.focus();
}
function onDocumentClick(event: MouseEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) close();
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) close(true);
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick);
  document.removeEventListener('keydown', onKeydown);
  clearTimeout(timer);
});
watch(() => route.path, () => close());
</script>

<template>
  <div class="bq-pagehead">
    <nav class="bq-crumbs" aria-label="Breadcrumb">
      <a :href="withBase('/')">Docs</a>
      <template v-if="section">
        <span class="bq-crumbs-sep" aria-hidden="true">/</span>
        <span>{{ section }}</span>
      </template>
    </nav>

    <div ref="root" class="bq-actions">
      <button type="button" class="bq-action" @click="copyPage">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h8" />
        </svg>
        <span>{{ state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy page' }}</span>
      </button>
      <button
        ref="toggle"
        type="button"
        class="bq-action bq-action-toggle"
        aria-haspopup="menu"
        :aria-expanded="open"
        aria-controls="bq-page-menu"
        aria-label="More ways to use this page"
        @click="open = !open"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div v-show="open" id="bq-page-menu" class="bq-menu" role="menu">
        <a role="menuitem" :href="mdHref" target="_blank" rel="noreferrer" @click="close()">
          <strong>View as Markdown</strong>
          <span>This page as plain text for AI tools</span>
        </a>
        <a role="menuitem" :href="claudeHref" target="_blank" rel="noreferrer" @click="close()">
          <strong>Open in Claude</strong>
          <span>Ask questions about this page</span>
        </a>
        <a role="menuitem" :href="chatgptHref" target="_blank" rel="noreferrer" @click="close()">
          <strong>Open in ChatGPT</strong>
          <span>Ask questions about this page</span>
        </a>
      </div>
      <span class="bq-sr" role="status">{{ state === 'copied' ? 'Page copied as Markdown' : '' }}</span>
    </div>
  </div>
</template>

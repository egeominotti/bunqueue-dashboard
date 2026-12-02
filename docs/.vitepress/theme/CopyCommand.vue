<script setup lang="ts">
import { ref } from 'vue';

const props = withDefaults(
  defineProps<{
    command: string;
    prompt?: string;
    label?: string;
  }>(),
  {
    prompt: '$',
    label: 'Copy command',
  }
);

const copied = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy() {
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(props.command);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok && typeof document !== 'undefined') {
    const area = document.createElement('textarea');
    area.value = props.command;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
  }
  if (ok) {
    copied.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      copied.value = false;
    }, 1800);
  }
}
</script>

<template>
  <div class="bq-cmd">
    <span class="bq-cmd-prompt" aria-hidden="true">{{ prompt }}</span>
    <code class="bq-cmd-code">{{ command }}</code>
    <button
      type="button"
      class="bq-cmd-btn"
      :class="{ 'is-copied': copied }"
      :aria-label="copied ? 'Copied' : label"
      @click="copy"
    >
      <svg
        v-if="!copied"
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
      <svg
        v-else
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
      <span>{{ copied ? 'Copied' : 'Copy' }}</span>
    </button>
  </div>
</template>

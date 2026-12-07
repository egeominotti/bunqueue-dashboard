<script setup lang="ts">
import { ref } from 'vue';
import { copyText } from './clipboard';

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
  if (!(await copyText(props.command))) return;
  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    copied.value = false;
  }, 1800);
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
      <span aria-hidden="true">{{ copied ? 'Copied' : 'Copy' }}</span>
    </button>
    <span class="bq-sr" role="status">{{ copied ? 'Command copied' : '' }}</span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { useData } from 'vitepress';
import { loadMermaid } from './mermaidRuntime';

const props = defineProps<{ encoded: string }>();
const { isDark } = useData();
const container = ref<HTMLElement>();
const error = ref('');
const id = `docs-mermaid-${useId().replace(/[^a-zA-Z0-9_-]/g, '-')}`;
let revision = 0;
async function render() {
  const current = ++revision;
  try {
    // Mermaid measures label text: wait for the web font so no label is clipped.
    await document.fonts?.ready;
    const mermaid = await loadMermaid(isDark.value);
    const { svg } = await mermaid.render(`${id}-${current}`, decodeURIComponent(props.encoded));
    if (current === revision && container.value) {
      // Mermaid sanitizes the SVG in strict mode; interactive callbacks remain disabled.
      container.value.innerHTML = svg;
      error.value = '';
    }
  } catch {
    if (current === revision) error.value = 'Diagram could not be rendered.';
  }
}
onMounted(render);
watch([() => props.encoded, isDark], render);
onBeforeUnmount(() => { revision++; });
</script>

<template>
  <div class="doc-diagram" role="img" aria-label="Diagram">
    <div ref="container"></div>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

/** Click a screenshot to see it at full size in a native dialog. Escape or a click closes it. */
const dialog = ref<HTMLDialogElement>();
const src = ref('');
const alt = ref('');

function onClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (!(target instanceof HTMLImageElement)) return;
  if (!target.closest('.vp-doc') || !target.matches('.bq-gallery-shot, [src*="screenshots"]')) return;
  if (target.closest('a')) return;
  src.value = target.currentSrc || target.src;
  alt.value = target.alt;
  dialog.value?.showModal();
}

onMounted(() => document.addEventListener('click', onClick));
onBeforeUnmount(() => document.removeEventListener('click', onClick));
</script>

<template>
  <dialog ref="dialog" class="bq-zoom" aria-label="Screenshot at full size" @click="dialog?.close()">
    <img v-if="src" :src="src" :alt="alt" />
    <form method="dialog">
      <button type="submit" class="bq-zoom-close">Close</button>
    </form>
  </dialog>
</template>

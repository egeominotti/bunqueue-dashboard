<script setup lang="ts">
import { withBase } from 'vitepress';

export interface DocCardItem {
  title: string;
  description: string;
  link: string;
  badge?: string;
  external?: boolean;
}

withDefaults(
  defineProps<{
    items: DocCardItem[];
    columns?: 2 | 3;
  }>(),
  {
    columns: 2,
  }
);

function resolveHref(item: DocCardItem): string {
  if (item.external || /^https?:\/\//.test(item.link)) return item.link;
  return withBase(item.link);
}
</script>

<template>
  <div class="bq-card-grid" :class="columns === 3 ? 'bq-card-grid-3' : 'bq-card-grid-2'">
    <a
      v-for="item in items"
      :key="item.link + item.title"
      class="bq-doc-card"
      :href="resolveHref(item)"
      :target="item.external ? '_blank' : undefined"
      :rel="item.external ? 'noreferrer' : undefined"
    >
      <div class="bq-doc-card-head">
        <span class="bq-doc-card-title">{{ item.title }}</span>
        <span v-if="item.badge" class="bq-doc-card-badge">{{ item.badge }}</span>
        <span class="bq-doc-card-arrow" aria-hidden="true">→</span>
      </div>
      <p class="bq-doc-card-desc">{{ item.description }}</p>
    </a>
  </div>
</template>

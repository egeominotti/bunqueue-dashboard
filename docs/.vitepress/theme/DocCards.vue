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
  <ul class="bq-links" :class="columns === 3 ? 'bq-links-3' : 'bq-links-2'">
    <li v-for="item in items" :key="item.link + item.title">
      <a
        :href="resolveHref(item)"
        :target="item.external ? '_blank' : undefined"
        :rel="item.external ? 'noreferrer' : undefined"
      >
        <span class="bq-links-title">
          {{ item.title }}
          <span v-if="item.badge" class="bq-links-badge">{{ item.badge }}</span>
        </span>
        <span class="bq-links-desc">{{ item.description }}</span>
      </a>
    </li>
  </ul>
</template>

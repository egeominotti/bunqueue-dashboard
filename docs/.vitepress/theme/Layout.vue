<script setup lang="ts">
import DefaultTheme from 'vitepress/theme';
import ImageZoom from './ImageZoom.vue';
import NotFound from './NotFound.vue';
import PageHeader from './PageHeader.vue';

const { Layout } = DefaultTheme;
</script>

<template>
  <Layout>
    <template #nav-bar-title-before>
      <span class="bq-mark" aria-hidden="true">(\(\</span>
    </template>
    <template #doc-before>
      <PageHeader />
    </template>
    <template #not-found>
      <NotFound />
    </template>
    <template #layout-bottom>
      <ImageZoom />
    </template>
  </Layout>
</template>

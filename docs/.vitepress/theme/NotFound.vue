<script setup lang="ts">
import { withBase } from 'vitepress';

const links = [
  { text: 'Quickstart', link: '/quickstart', desc: 'Install and connect in a few minutes' },
  { text: 'User Guide', link: '/user-guide', desc: 'One guide per dashboard screen' },
  { text: 'Configuration', link: '/configuration', desc: 'Every flag and environment variable' },
  { text: 'Troubleshooting', link: '/troubleshooting', desc: 'Error message, cause, and fix' },
];
</script>

<template>
  <div class="bq-404">
    <p class="bq-404-code">404 <span>/ page not found</span></p>
    <h1>This page does not exist</h1>
    <p class="bq-404-lead">
      The link may be old, or the page moved when the docs were reorganized. Search with
      <kbd>/</kbd> or start from one of these pages.
    </p>
    <ul class="bq-links bq-links-2">
      <li v-for="item in links" :key="item.link">
        <a :href="withBase(item.link)">
          <span class="bq-links-title">{{ item.text }}</span>
          <span class="bq-links-desc">{{ item.desc }}</span>
        </a>
      </li>
    </ul>
    <p><a class="bq-btn" :href="withBase('/')">Go to the docs home</a></p>
  </div>
</template>

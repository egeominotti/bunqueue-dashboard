<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { withBase } from 'vitepress';
import { APP_URL } from '../site';

/**
 * The dashboard's eight numbered views as real screenshots, switched with the same
 * `[1]` to `[8]` tab bar and number keys as the app. Dark mode shows the default
 * Cyber theme, light mode shows the dashboard's own Light theme.
 */
const dark = import.meta.glob<string>('../../screenshots/*.png', { eager: true, import: 'default' });
const light = import.meta.glob<string>('../../screenshots/light/*.png', { eager: true, import: 'default' });

interface View {
  key: string;
  label: string;
  file: string;
  title: string;
  text: string;
  link: string;
}

const views: View[] = [
  { key: '1', label: 'Overview', file: 'overview', title: 'Overview', text: 'Throughput, latency, totals, and every queue at a glance.', link: '/guide/overview' },
  { key: '2', label: 'Queues', file: 'queues', title: 'Queues', text: 'Live counts for each queue. Pause, resume, or open one queue.', link: '/guide/queues' },
  { key: '3', label: 'Workers', file: 'workers', title: 'Workers', text: 'Every worker with its host, current job, and uptime.', link: '/guide/workers' },
  { key: '4', label: 'Crons', file: 'cron', title: 'Cron Jobs', text: 'Create, edit, and preview repeating schedules.', link: '/guide/cron' },
  { key: '5', label: 'DLQ', file: 'dlq', title: 'Dead Letter Queue', text: 'Jobs that failed every retry, with the reason for each.', link: '/guide/dlq' },
  { key: '6', label: 'Activity', file: 'logs', title: 'Logs', text: 'Job events as they happen, with filters.', link: '/guide/logs' },
  { key: '7', label: 'Workflows', file: 'workflows', title: 'Workflow Engine', text: 'Durable executions, signals, and saga compensation.', link: '/guide/workflows' },
  { key: '8', label: 'Nodes', file: 'fleet', title: 'Fleet', text: 'Every broker in your fleet, side by side.', link: '/guide/fleet' },
];

const active = ref(0);
const root = ref<HTMLElement>();
const tabs = ref<HTMLButtonElement[]>([]);
let onScreen = false;
let observer: IntersectionObserver | undefined;

function select(index: number, focus = false) {
  active.value = (index + views.length) % views.length;
  if (focus) tabs.value[active.value]?.focus();
}

/** Number keys switch views while the gallery is on screen, as they do in the dashboard. */
function onKeydown(event: KeyboardEvent) {
  if (!onScreen || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
  const index = views.findIndex((view) => view.key === event.key);
  if (index >= 0) select(index);
}

function onTabKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowRight') select(active.value + 1, true);
  else if (event.key === 'ArrowLeft') select(active.value - 1, true);
  else if (event.key === 'Home') select(0, true);
  else if (event.key === 'End') select(views.length - 1, true);
  else return;
  event.preventDefault();
}

onMounted(() => {
  observer = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
  });
  if (root.value) observer.observe(root.value);
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div ref="root" class="bq-gallery">
    <div class="bq-gallery-tabs" role="tablist" aria-label="Dashboard views" @keydown="onTabKeydown">
      <button
        v-for="(view, index) in views"
        :id="`bq-view-tab-${view.key}`"
        :key="view.key"
        ref="tabs"
        type="button"
        role="tab"
        :aria-selected="index === active"
        :aria-controls="`bq-view-${view.key}`"
        :tabindex="index === active ? 0 : -1"
        @click="select(index)"
      >
        <span aria-hidden="true">[{{ view.key }}]</span> {{ view.label }}
      </button>
    </div>

    <div
      v-for="(view, index) in views"
      v-show="index === active"
      :id="`bq-view-${view.key}`"
      :key="view.key"
      class="bq-gallery-panel"
      role="tabpanel"
      :aria-labelledby="`bq-view-tab-${view.key}`"
    >
      <img
        class="bq-gallery-shot bq-only-dark"
        :src="dark[`../../screenshots/${view.file}.png`]"
        :alt="`${view.title} screen of bunqueue dashboard. ${view.text}`"
        width="1280"
        height="800"
        loading="lazy"
        decoding="async"
      />
      <img
        class="bq-gallery-shot bq-only-light"
        :src="light[`../../screenshots/light/${view.file}.png`]"
        :alt="`${view.title} screen of bunqueue dashboard in the Light theme. ${view.text}`"
        width="1280"
        height="800"
        loading="lazy"
        decoding="async"
      />
      <p class="bq-gallery-caption">
        <span><strong>{{ view.title }}.</strong> {{ view.text }}</span>
        <a :href="withBase(view.link)">Read the {{ view.title }} guide</a>
      </p>
    </div>

    <p class="bq-gallery-note">
      Real screenshots of the dashboard on sample data. Press <kbd>1</kbd> to <kbd>8</kbd> to switch
      views, as you do in the app, or <a :href="APP_URL" target="_blank" rel="noreferrer">open the live demo</a>.
    </p>
  </div>
</template>

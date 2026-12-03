<script lang="ts">
  import {
    EVENT_COLORS,
    formatIn,
    getEventButtonLabel,
    getEventDetail,
    getTileState,
    type GoproEvent,
    type GoproEventKind,
    type PipState,
  } from '#lib/utils/gopro-sensors.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheck } from '@mdi/js';
  import { t } from 'svelte-i18n';

  // One counter of the sensor section (layout A): how many happened so far, a numbered button per event that
  // jumps to it, and what is happening now or next.

  interface Props {
    kind: GoproEventKind;
    title: string;
    /** An mdi icon; airtime has its own drawing. */
    icon?: string;
    events: GoproEvent[];
    time: number;
    /** Shown once every event has passed, e.g. the total airtime. */
    summary?: string;
    onJump: (event: GoproEvent) => void;
  }

  let { kind, title, icon, events, time, summary, onJump }: Props = $props();

  const colors = $derived(EVENT_COLORS[kind]);
  const tile = $derived(getTileState(events, time));
  const isCrash = $derived(kind === 'crash');

  const pipClass = (pip: PipState) => {
    switch (pip) {
      case 'live': {
        return colors.solid;
      }
      case 'done': {
        return colors.soft;
      }
      case 'next': {
        return 'border-dark text-dark';
      }
      case 'later': {
        return 'border-light-300 text-muted';
      }
    }
  };

  const footer = $derived.by(() => {
    if (tile.live) {
      return { left: getEventDetail($t, tile.live), right: formatClock(tile.live.t), live: true };
    }
    if (tile.next) {
      return {
        left: $t('gopro_sensor_next_at', { values: { time: formatClock(tile.next.t) } }),
        right: formatIn($t, tile.next.t - time),
      };
    }
    if (events.length > 0) {
      return { left: $t('gopro_sensor_all_passed'), right: summary };
    }
    return { left: $t('gopro_sensor_none') };
  });
</script>

<div
  class="relative flex min-w-0 flex-col gap-2 rounded-2xl border p-3 transition-colors {tile.live
    ? 'border-primary-200 bg-primary-50'
    : 'border-light-200 bg-light-100'}"
  data-gopro-event-tile={kind}
>
  <!-- On the top border, out of the layout: showing and hiding it never moves or resizes anything. -->
  {#if tile.live}
    <span
      class="absolute inset-e-3 top-0 -translate-y-1/2 rounded-full border px-2 text-xs leading-[18px] font-medium whitespace-nowrap {colors.soft}"
      data-gopro-event-live
    >
      {tile.inProgress ? $t('gopro_sensor_in_air') : $t('gopro_sensor_just_now')}
    </span>
  {/if}

  <div class="flex items-center gap-1.5 text-sm whitespace-nowrap text-muted">
    {#if kind === 'airtime'}
      <svg class="size-[18px] shrink-0 {colors.icon}" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M2.5,20C5.5,9.5 18.5,9.5 21.5,20"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
        />
        <circle cx="12" cy="7" r="3" fill="currentColor" />
      </svg>
    {:else if icon}
      <Icon {icon} size="18" class="shrink-0 {isCrash && events.length === 0 ? 'text-muted' : colors.icon}" />
    {/if}
    <span class="truncate">{title}</span>
  </div>

  <div class="flex min-h-9 items-baseline gap-1 whitespace-nowrap tabular-nums">
    <span class="text-4xl leading-none font-semibold" data-gopro-event-done>{tile.done}</span>
    {#if !isCrash}
      <span class="text-lg text-muted">/ {events.length}</span>
    {/if}
    <span class="text-sm text-muted">
      {$t('gopro_sensor_times', { values: { count: isCrash ? tile.done : events.length } })}
    </span>
  </div>

  {#if isCrash && events.length === 0}
    <div class="flex min-h-8 items-center">
      <span
        class="inline-flex max-w-full items-center gap-1 rounded-lg border border-success-200 bg-success-50 px-2.5 py-0.5 text-sm font-medium text-success-900"
      >
        <Icon icon={mdiCheck} size="16" class="shrink-0" />
        {$t('gopro_sensor_no_crash')}
      </span>
    </div>
    <p class="text-sm text-muted">{$t('gopro_sensor_crash_hint')}</p>
  {:else}
    {#if events.length > 0}
      <!-- Up to 5 buttons a row, as wide as the row allows when there are fewer. -->
      <div class="grid gap-1" style:grid-template-columns="repeat({Math.min(events.length, 5)}, minmax(0, 1fr))">
        {#each events as event, index (index)}
          {const pip = $derived(tile.pips[index])}
          <button
            type="button"
            class="h-8 min-w-0 rounded-lg border text-sm font-medium tabular-nums transition-opacity hover:opacity-85 {pipClass(
              pip,
            )}"
            aria-label={getEventButtonLabel($t, event)}
            title={getEventButtonLabel($t, event)}
            aria-current={pip === 'live' ? 'true' : undefined}
            data-pip={pip}
            onclick={() => onJump(event)}
          >
            {event.index}
          </button>
        {/each}
      </div>
    {/if}
    <div class="flex justify-between gap-1 text-sm whitespace-nowrap tabular-nums" data-gopro-event-footer>
      <span class="min-w-0 truncate {footer.live ? 'text-dark' : 'text-muted'}">{footer.left}</span>
      {#if footer.right && !isCrash}
        <span class="shrink-0 text-muted">{footer.right}</span>
      {/if}
    </div>
  {/if}
</div>

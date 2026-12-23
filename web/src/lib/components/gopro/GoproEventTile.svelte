<script lang="ts">
  import GoproEventIcon from '#lib/components/gopro/GoproEventIcon.svelte';
  import {
    EVENT_COLORS,
    formatIn,
    getEventButtonLabel,
    getEventDetail,
    getTileState,
    type GoproEvent,
    type GoproEventKind,
  } from '#lib/utils/gopro-sensors.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import { Icon } from '@immich/ui';
  import { mdiCheck, mdiSkipNext } from '@mdi/js';
  import { t } from 'svelte-i18n';

  // One counter of the sensor section (layout A): how many happened so far, and what is happening now or next.
  // A click anywhere on it jumps to the next one.

  interface Props {
    kind: GoproEventKind;
    title: string;
    events: GoproEvent[];
    time: number;
    /** Shown once every event has passed, e.g. the longest airtime. */
    summary?: string;
    /** The event a click jumps to; without one the tile is no button. */
    target?: GoproEvent;
    onJump: (event: GoproEvent) => void;
  }

  let { kind, title, events, time, summary, target, onJump }: Props = $props();

  const tile = $derived(getTileState(events, time));
  const noCrash = $derived(kind === 'crash' && events.length === 0);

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
      class="absolute inset-e-3 top-0 -translate-y-1/2 rounded-full border px-2 text-xs leading-[18px] font-medium whitespace-nowrap {EVENT_COLORS[
        kind
      ].soft}"
      data-gopro-event-live
    >
      {tile.inProgress ? $t('gopro_sensor_in_air') : $t('gopro_sensor_just_now')}
    </span>
  {/if}

  <div class="flex items-center gap-1 text-sm whitespace-nowrap text-muted">
    <GoproEventIcon {kind} size={18} muted={noCrash} />
    <span class="min-w-0 flex-1 truncate">{title}</span>
    <!-- Keeps its place when there is nothing to jump to. -->
    <Icon icon={mdiSkipNext} size="16" class="-me-1.5 shrink-0 {target ? '' : 'invisible'}" />
  </div>

  <div class="flex min-h-9 items-baseline gap-1 whitespace-nowrap tabular-nums">
    <span class="text-4xl leading-none font-semibold" data-gopro-event-done>{tile.done}</span>
    <span class="text-lg text-muted" data-gopro-event-total>/ {events.length}</span>
    <span class="text-sm text-muted">{$t('gopro_sensor_times', { values: { count: events.length } })}</span>
  </div>

  {#if noCrash}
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
    <div class="flex justify-between gap-1 text-sm whitespace-nowrap tabular-nums" data-gopro-event-footer>
      <span class="min-w-0 truncate {footer.live ? 'text-dark' : 'text-muted'}">{footer.left}</span>
      {#if footer.right}
        <span class="shrink-0 text-muted">{footer.right}</span>
      {/if}
    </div>
  {/if}

  {#if target}
    {const event = $derived(target)}
    <button
      type="button"
      class="absolute -inset-px rounded-2xl transition-colors hover:bg-dark/5 focus-visible:outline-2 focus-visible:outline-primary"
      aria-label={getEventButtonLabel($t, event)}
      title={getEventButtonLabel($t, event)}
      data-gopro-event-jump
      onclick={() => onJump(event)}
    ></button>
  {/if}
</div>

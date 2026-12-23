<script lang="ts">
  import GoproEventTile from '#lib/components/gopro/GoproEventTile.svelte';
  import GoproEventTimeline from '#lib/components/gopro/GoproEventTimeline.svelte';
  import GoproSensorGauges from '#lib/components/gopro/GoproSensorGauges.svelte';
  import GoproSensorOther from '#lib/components/gopro/GoproSensorOther.svelte';
  import FormatMessage from '#lib/elements/FormatMessage.svelte';
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import {
    EVENT_COLORS,
    EVENT_KINDS,
    EVENT_LEAD_SECONDS,
    formatAgo,
    formatDb,
    formatIn,
    getEventLine,
    getEventLists,
    getNeighbours,
    getNextEvent,
    type GoproEvent,
    type GoproEventKind,
  } from '#lib/utils/gopro-sensors.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import type { GoproDataDto, GoproSeriesDto } from '@immich/sdk';
  import { t } from 'svelte-i18n';

  // The body of the sensor events section in Action mode, layout A "live gauges" (gopro/SPEC.md, section 3).
  // Everything follows the video; the tiles, the marks on the timeline and the previous/next rows jump to an event.

  interface Props {
    assetId: string;
    data: GoproDataDto;
    series: GoproSeriesDto;
  }

  let { assetId, data, series }: Props = $props();

  const time = $derived(goproManager.getTime(assetId) ?? 0);
  const lists = $derived(getEventLists(data));

  // The event last jumped to; see getNextEvent.
  let jumpedTo = $state.raw<GoproEvent>();
  const neighbours = $derived(getNeighbours(lists, time, jumpedTo?.t));

  // A tile stays with its own kind, and only a jump to that kind moves it on.
  const getTarget = (kind: GoproEventKind) =>
    getNextEvent(lists[kind], time, jumpedTo?.kind === kind ? jumpedTo.t : undefined);

  const jump = (event: GoproEvent) => {
    jumpedTo = event;
    goproManager.seek(assetId, event.t - EVENT_LEAD_SECONDS);
  };

  const maxOf = (events: GoproEvent[]) => (events.length > 0 ? Math.max(...events.map(({ value }) => value)) : 0);

  const rows = $derived([
    { label: $t('gopro_sensor_previous'), event: neighbours.previous, empty: $t('gopro_sensor_no_previous') },
    { label: $t('gopro_sensor_next'), event: neighbours.next, empty: $t('gopro_sensor_no_next') },
  ]);
</script>

<div class="px-4 pb-4" data-gopro-sensor>
  <p class="flex items-center gap-2 pb-2 text-sm whitespace-nowrap text-muted">
    <span class="size-2 shrink-0 rounded-full bg-primary"></span>
    <span>
      <FormatMessage key="gopro_sensor_live" values={{ time: formatClock(time) }}>
        {#snippet children({ message })}
          <span class="text-dark tabular-nums">{message}</span>
        {/snippet}
      </FormatMessage>
    </span>
  </p>

  {#if data.track && data.gps}
    <GoproSensorGauges track={data.track} gps={data.gps} {time} />
  {/if}

  <!-- Room above each row for the "in the air" and "just now" labels on the tile borders. -->
  <div class="mt-3.5 grid grid-cols-2 gap-x-2 gap-y-3.5">
    <GoproEventTile
      kind="airtime"
      title={$t('gopro_sensor_kind_airtime')}
      events={lists.airtime}
      {time}
      summary={$t('gopro_sensor_max_airtime', { values: { seconds: maxOf(lists.airtime).toFixed(2) } })}
      target={getTarget('airtime')}
      onJump={jump}
    />
    <GoproEventTile
      kind="impact"
      title={$t('gopro_sensor_impacts')}
      events={lists.impact}
      {time}
      summary={$t('gopro_sensor_max_g', { values: { g: maxOf(lists.impact).toFixed(1) } })}
      target={getTarget('impact')}
      onJump={jump}
    />
    <GoproEventTile
      kind="loud"
      title={$t('gopro_sensor_loud')}
      events={lists.loud}
      {time}
      summary={$t('gopro_sensor_max_db', { values: { db: formatDb(maxOf(lists.loud)) } })}
      target={getTarget('loud')}
      onJump={jump}
    />
    <GoproEventTile
      kind="crash"
      title={$t('gopro_sensor_kind_crash')}
      events={lists.crash}
      {time}
      target={getTarget('crash')}
      onJump={jump}
    />
  </div>

  {#if EVENT_KINDS.some((kind) => lists[kind].length > 0)}
    <GoproEventTimeline {lists} {time} duration={data.duration} onJump={jump} />
  {/if}

  <div class="mt-3 border-t border-light-200 pt-2">
    {#each rows as row, index (index)}
      {#if row.event}
        {const event = $derived(row.event)}
        <button
          type="button"
          class="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-start text-sm font-medium transition-colors hover:bg-subtle/50"
          title={$t('gopro_sensor_jump_to', { values: { time: formatClock(event.t) } })}
          data-gopro-event-row={index === 0 ? 'previous' : 'next'}
          onclick={() => jump(event)}
        >
          <span class="min-w-11 shrink-0 text-muted">{row.label}</span>
          <svg class="size-2.5 shrink-0 {EVENT_COLORS[event.kind].icon}" viewBox="0 0 10 10" aria-hidden="true">
            {#if index === 0}
              <circle cx="5" cy="5" r="5" fill="currentColor" />
            {:else}
              <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2" />
            {/if}
          </svg>
          <span class="min-w-0 flex-1 truncate">{getEventLine($t, event)}</span>
          <span class="shrink-0 text-muted tabular-nums">
            {index === 0 ? formatAgo($t, time - event.t) : formatIn($t, event.t - time)}
          </span>
        </button>
      {:else}
        <div
          class="flex min-h-10 items-center gap-2.5 px-2 text-sm text-muted"
          data-gopro-event-row={index === 0 ? 'previous' : 'next'}
        >
          <span class="min-w-11 shrink-0">{row.label}</span>
          <span>{row.empty}</span>
        </div>
      {/if}
    {/each}
    <p class="px-2 pt-2 text-sm text-muted">{$t('gopro_sensor_jump_hint')}</p>
  </div>

  <div class="mt-4">
    <GoproSensorOther {series} stats={data.stats} {time} />
  </div>
</div>

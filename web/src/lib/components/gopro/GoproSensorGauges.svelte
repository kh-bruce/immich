<script lang="ts">
  import { SPEED_SEGMENTS, getSpeedScale } from '#lib/utils/gopro-sensors.ts';
  import { getTrackPoint } from '#lib/utils/gopro-track.ts';
  import { toKmh, valueAt } from '#lib/utils/gopro.ts';
  import type { GoproGpsSummaryDto, GoproTrackDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiMapMarkerPath, mdiSpeedometer, mdiTerrain } from '@mdi/js';
  import { t } from 'svelte-i18n';

  // Speed, altitude and distance covered at the playback position (layout A), from the GPS track.

  interface Props {
    track: GoproTrackDto;
    gps: GoproGpsSummaryDto;
    time: number;
  }

  let { track, gps, time }: Props = $props();

  const point = $derived(getTrackPoint(track, time));

  const speed = $derived(Math.round(point?.speed ?? 0));
  const maxSpeed = $derived(toKmh(gps.maxSpeed));
  const scale = $derived(getSpeedScale(maxSpeed));
  const lit = $derived(Math.round(((point?.speed ?? 0) / scale) * SPEED_SEGMENTS));
  const maxAt = $derived(Math.min(100, (maxSpeed / scale) * 100));

  const altitude = $derived(Math.round(point?.altitude ?? track.altitude[0] ?? 0));
  const maxAltitude = $derived(Math.round(gps.maxAltitude));
  const minAltitude = $derived(Math.round(gps.minAltitude));
  const altitudeAt = $derived(
    maxAltitude > minAltitude
      ? Math.min(
          100,
          Math.max(0, (((point?.altitude ?? 0) - gps.minAltitude) / (gps.maxAltitude - gps.minAltitude)) * 100),
        )
      : 50,
  );
  const altitudeNote = $derived.by(() => {
    const below = Math.round((track.altitude[0] ?? 0) - (point?.altitude ?? 0));
    if (below > 0) {
      return $t('gopro_sensor_below_start', { values: { metres: below } });
    }
    return below < 0
      ? $t('gopro_sensor_above_start', { values: { metres: -below } })
      : $t('gopro_sensor_level_with_start');
  });

  const total = $derived(Math.round(gps.distance));
  const covered = $derived(Math.min(total, Math.round(valueAt(track.t, track.distance, time) ?? 0)));
  const coveredAt = $derived(total > 0 ? Math.min(100, (covered / total) * 100) : 0);
</script>

<div
  class="grid grid-cols-[minmax(0,0.85fr)_1px_minmax(0,1fr)] gap-2.5 rounded-2xl border border-light-200 bg-light-100 p-4"
  data-gopro-gauges
>
  <div class="min-w-0">
    <div class="flex items-center gap-1.5 text-sm text-muted">
      <Icon icon={mdiSpeedometer} size="18" class="shrink-0" />
      <span>{$t('gopro_sensor_speed')}</span>
    </div>
    <div class="mt-1 flex items-baseline gap-1.5">
      <span class="text-[52px] leading-none font-semibold tabular-nums" data-gopro-speed>{speed}</span>
      <span class="text-sm text-muted">km/h</span>
    </div>
    <div
      class="relative mt-3 flex h-1.5 gap-0.5"
      role="img"
      aria-label={$t('gopro_sensor_speed_label', { values: { speed, max: maxSpeed.toFixed(1) } })}
    >
      {#each { length: SPEED_SEGMENTS }, index (index)}
        <span class="h-1.5 min-w-0 flex-1 rounded-full {index < lit ? 'bg-primary' : 'bg-light-200'}"></span>
      {/each}
      <span class="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-dark" style:left="{maxAt}%"></span>
    </div>
    <div class="mt-1.5 flex justify-between text-xs text-muted tabular-nums">
      <span>0</span>
      <span>{$t('gopro_sensor_speed_max', { values: { speed: maxSpeed.toFixed(1) } })}</span>
    </div>
  </div>

  <div class="bg-light-200"></div>

  <div class="flex min-w-0 gap-2">
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-1.5 text-sm text-muted">
        <Icon icon={mdiTerrain} size="18" class="shrink-0" />
        <span>{$t('gopro_sensor_altitude')}</span>
      </div>
      <div class="mt-2 flex items-baseline gap-1">
        <span class="text-[38px] leading-none font-semibold tabular-nums" data-gopro-altitude>{altitude}</span>
        <span class="text-sm text-muted">m</span>
      </div>
      <!-- Room for two lines, so the card keeps its height when a longer note wraps. -->
      <div class="mt-2 min-h-10 text-sm text-muted tabular-nums" data-gopro-altitude-note>{altitudeNote}</div>
    </div>
    <!-- The highest and the lowest altitude of the video, as numbers at the two ends of the bar. -->
    <div
      class="flex shrink-0 flex-col items-center gap-1.5 text-xs leading-none text-muted tabular-nums"
      role="img"
      aria-label={$t('gopro_sensor_altitude_label', { values: { max: maxAltitude, min: minAltitude } })}
      title={$t('gopro_sensor_altitude_label', { values: { max: maxAltitude, min: minAltitude } })}
    >
      <span data-gopro-altitude-max>{maxAltitude}</span>
      <div class="relative w-2.5 flex-1">
        <span class="absolute inset-y-0 left-[3px] w-1 rounded-full bg-light-200"></span>
        <span class="absolute bottom-0 left-[3px] w-1 rounded-full bg-primary/15" style:height="{altitudeAt}%"></span>
        <span class="absolute left-0 h-1 w-2.5 translate-y-1/2 rounded-full bg-primary" style:bottom="{altitudeAt}%"
        ></span>
      </div>
      <span data-gopro-altitude-min>{minAltitude}</span>
    </div>
  </div>
</div>

<div class="mt-2 rounded-2xl border border-light-200 bg-light-100 p-4" data-gopro-distance>
  <div class="flex items-center justify-between text-sm text-muted">
    <span class="flex items-center gap-1.5">
      <Icon icon={mdiMapMarkerPath} size="18" class="shrink-0" />
      {$t('gopro_sensor_distance')}
    </span>
    <span class="tabular-nums">{Math.round(coveredAt)}%</span>
  </div>
  <div class="mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
    <span class="text-[34px] leading-tight font-semibold">{covered}</span>
    <span class="text-lg text-muted">/ {total} m</span>
    <span class="ms-auto text-sm whitespace-nowrap text-muted">
      {covered < total
        ? $t('gopro_sensor_distance_left', { values: { metres: total - covered } })
        : $t('gopro_sensor_distance_end')}
    </span>
  </div>
  <div
    class="relative mt-3 mb-0.5 h-2 rounded-full bg-light-200"
    role="progressbar"
    aria-label={$t('gopro_sensor_distance')}
    aria-valuemin={0}
    aria-valuemax={total}
    aria-valuenow={covered}
  >
    <span class="absolute inset-y-0 left-0 rounded-full bg-primary" style:width="{coveredAt}%"></span>
    <span
      class="absolute top-[-5px] size-[18px] rounded-full border-3 border-light-100 bg-primary"
      style:left="calc((100% - 18px) * {coveredAt / 100})"
    ></span>
  </div>
</div>

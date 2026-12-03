<script lang="ts">
  import { formatDb, getSeriesValue } from '#lib/utils/gopro-sensors.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import type { GoproSeriesDto, GoproStatsDto } from '@immich/sdk';
  import { t } from 'svelte-i18n';

  // The less important readings, listed plainly (gopro/SPEC.md, section 3): values at the playback position
  // next to the figures for the whole video.

  interface Props {
    series: GoproSeriesDto;
    stats: GoproStatsDto;
    time: number;
  }

  let { series, stats, time }: Props = $props();

  const NONE = '—';

  const rows = $derived.by(() => {
    const at = (key: keyof GoproSeriesDto) => getSeriesValue(series, key, time);
    const g = at('gMax');
    const rms = at('audioRms');
    const peak = at('audioPeak');
    const lean = at('lean');
    const wind = at('wind');
    const wet = at('micWet');

    let gValue = g === null ? NONE : `${g.toFixed(1)} g`;
    if (g !== null && stats.maxG !== null) {
      gValue = $t('gopro_sensor_g_value', { values: { g: g.toFixed(1), max: stats.maxG.toFixed(1) } });
    }
    let leanValue = NONE;
    if (lean !== null) {
      const degrees = Math.round(Math.abs(lean));
      if (degrees === 0) {
        leanValue = '0°';
      } else {
        leanValue =
          lean < 0
            ? $t('gopro_sensor_lean_left', { values: { degrees } })
            : $t('gopro_sensor_lean_right', { values: { degrees } });
      }
    }

    return [
      { label: $t('gopro_sensor_g'), value: gValue },
      {
        label: $t('gopro_sensor_audio'),
        value:
          rms === null
            ? NONE
            : $t('gopro_sensor_audio_value', {
                values: { rms: formatDb(rms), peak: peak === null ? NONE : formatDb(peak) },
              }),
      },
      { label: $t('gopro_sensor_lean'), value: leanValue },
      {
        label: $t('gopro_sensor_acceleration'),
        value:
          stats.rawPeakG === null
            ? NONE
            : $t('gopro_sensor_acceleration_value', { values: { g: stats.rawPeakG.toFixed(1) } }),
      },
      {
        label: $t('gopro_sensor_airtime_time'),
        value: $t('gopro_sensor_airtime_value', {
          values: { total: stats.airtimeTotal.toFixed(2), longest: stats.airtimeLongest.toFixed(2) },
        }),
      },
      // The camera's wind meter, 0 to 100 (gopro/PART1.md, step 2).
      { label: $t('gopro_sensor_wind'), value: wind === null ? NONE : `${Math.round(wind)} / 100` },
      { label: $t('gopro_sensor_mic_wet'), value: wet === null ? NONE : wet ? $t('yes') : $t('no') },
    ];
  });
</script>

<div class="rounded-2xl border border-light-200 bg-light-100 px-4 py-3" data-gopro-sensor-other>
  <p class="pb-2 text-sm font-medium text-primary">
    {$t('gopro_sensor_other', { values: { time: formatClock(time) } })}
  </p>
  <dl class="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm tabular-nums">
    {#each rows as row (row.label)}
      <dt class="text-muted">{row.label}</dt>
      <dd>{row.value}</dd>
    {/each}
  </dl>
</div>

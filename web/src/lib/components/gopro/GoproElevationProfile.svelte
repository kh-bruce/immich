<script lang="ts">
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { getElevationPaths, getTrackFraction, getTrackPoint } from '#lib/utils/gopro-track.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import type { GoproGpsSummaryDto, GoproTrackDto } from '@immich/sdk';
  import { t } from 'svelte-i18n';

  // Altitude over the video, with a line at the playback position (gopro/SPEC.md, section 3).

  interface Props {
    assetId: string;
    track: GoproTrackDto;
    gps: GoproGpsSummaryDto;
  }

  let { assetId, track, gps }: Props = $props();

  // The SVG is stretched to the panel width, 64 px high. The highest and the lowest point stay 12 px from the
  // top and the bottom, where their labels go, so the labels never sit on the line.
  const WIDTH = 1000;
  const HEIGHT = 64;
  const PADDING = 12;

  const paths = $derived(getElevationPaths(track, WIDTH, HEIGHT, PADDING));
  const time = $derived(goproManager.getTime(assetId) ?? 0);
  const altitude = $derived(getTrackPoint(track, time)?.altitude);
  const left = $derived(getTrackFraction(track, time) * 100);
  const start = $derived(Math.round(track.altitude[0] ?? 0));
  const end = $derived(Math.round(track.altitude.at(-1) ?? 0));
</script>

{#if paths}
  <div class="px-4 pt-4 pb-1" data-gopro-elevation>
    <div class="flex items-baseline justify-between gap-2 text-sm text-muted">
      <span>{$t('gopro_elevation_profile')}</span>
      <span class="tabular-nums" data-gopro-elevation-now>
        {formatClock(time)} · {Math.round(altitude ?? start)} m
      </span>
    </div>
    <div class="relative mt-1 h-16">
      <svg
        class="size-full overflow-visible text-primary"
        viewBox="0 0 {WIDTH} {HEIGHT}"
        preserveAspectRatio="none"
        role="img"
        aria-label={$t('gopro_elevation_profile_label', { values: { start, end } })}
      >
        <path d={paths.area} fill="currentColor" fill-opacity="0.15" />
        <path d={paths.line} fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" />
      </svg>
      <span
        class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-dark"
        style:left="{left}%"
        data-gopro-elevation-cursor
      ></span>
      <span class="absolute top-0 left-0 text-[11px] leading-none text-muted tabular-nums"
        >{Math.round(gps.maxAltitude)} m</span
      >
      <span class="absolute right-0 bottom-0 text-[11px] leading-none text-muted tabular-nums"
        >{Math.round(gps.minAltitude)} m</span
      >
    </div>
  </div>
{/if}

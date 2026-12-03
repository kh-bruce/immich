<script lang="ts">
  import GoproElevationProfile from '#lib/components/gopro/GoproElevationProfile.svelte';
  import GoproLazyTrackMap from '#lib/components/gopro/GoproLazyTrackMap.svelte';
  import GoproTrailLegend from '#lib/components/gopro/GoproTrailLegend.svelte';
  import GoproTrailList from '#lib/components/gopro/GoproTrailList.svelte';
  import { formatDescent, formatDistance, toKmh } from '#lib/utils/gopro.ts';
  import type { GoproGpsSummaryDto, GoproTrackDto, GoproTrailSegmentDto } from '@immich/sdk';
  import { t } from 'svelte-i18n';

  // The body of the track section in Action mode (gopro/SPEC.md, sections 3 and 4): numbers, the map with its
  // legend, the elevation profile and the trails the video went along.

  interface Props {
    assetId: string;
    track: GoproTrackDto;
    gps: GoproGpsSummaryDto;
    // null without trails: outside the trail data, or the GPS too far from any way
    trails: GoproTrailSegmentDto[] | null;
  }

  let { assetId, track, gps, trails }: Props = $props();

  const stats = $derived([
    { label: $t('gopro_track_distance'), value: formatDistance(gps.distance) },
    { label: $t('gopro_track_descent'), value: formatDescent(gps.descent) },
    { label: $t('gopro_track_max_speed'), value: `${toKmh(gps.maxSpeed).toFixed(1)} km/h` },
    { label: $t('gopro_track_average_speed'), value: `${Math.round(toKmh(gps.averageSpeed))} km/h` },
  ]);
</script>

<!-- Two columns: "Max speed" and "46.7 km/h" do not fit four to a row in the 360 px panel. -->
<dl class="grid grid-cols-2 gap-2 px-4 pb-4">
  {#each stats as stat (stat.label)}
    <div class="min-w-0 rounded-xl border border-light-200 bg-light-100 px-2.5 py-2">
      <dt class="truncate text-xs text-muted">{stat.label}</dt>
      <dd class="font-medium tabular-nums">{stat.value}</dd>
    </div>
  {/each}
</dl>
<GoproLazyTrackMap {assetId} {track} {trails} />
{#if trails && trails.length > 0}
  <GoproTrailLegend {assetId} />
{/if}
<GoproElevationProfile {assetId} {track} {gps} />
{#if trails && trails.length > 0}
  <GoproTrailList {assetId} segments={trails} />
{/if}
<div class="pb-3"></div>

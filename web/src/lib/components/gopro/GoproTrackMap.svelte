<script lang="ts" module>
  import { addProtocol, setWorkerUrl } from 'maplibre-gl';
  import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
  import { Protocol } from 'pmtiles';

  // The same setup as shared-components/map/Map.svelte, which may not have been loaded yet.
  setWorkerUrl(workerUrl);
  void addProtocol('pmtiles', new Protocol().tile);
</script>

<script lang="ts">
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
  import { getAssetGoproTrailsQuery } from '#lib/queries/gopro.query.ts';
  import { mapSettings } from '#lib/stores/preferences.store.ts';
  import {
    getLabelAlign,
    getPlayedLine,
    getTrackBounds,
    getTrackLine,
    getTrackPoint,
    type LngLat,
  } from '#lib/utils/gopro-track.ts';
  import { MAP_STYLE_ORDER, getTrailFeatures, getTrailLabelAt, getTrailPaint } from '#lib/utils/gopro-trails.ts';
  import type { GoproTrackDto, GoproTrailSegmentDto } from '@immich/sdk';
  import { Theme, themeManager } from '@immich/ui';
  import { createQuery } from '@tanstack/svelte-query';
  import type { FeatureCollection, LineString } from 'geojson';
  import { t } from 'svelte-i18n';
  import {
    AttributionControl,
    GeoJSON,
    LineLayer,
    MapLibre,
    Marker,
    NavigationControl,
    ScaleControl,
  } from 'svelte-maplibre';

  // The GPS track of a GoPro video (gopro/SPEC.md, sections 2 to 4): the line, its start and end, the current
  // playback position with the trail it is on, which follows the video, and the trails around it coloured by
  // difficulty.

  interface Props {
    assetId: string;
    track: GoproTrackDto;
    trails: GoproTrailSegmentDto[] | null;
  }

  let { assetId, track, trails }: Props = $props();

  const query = createPreloadedQuery(getPublicConfigQuery);
  // Only asked for when the server matched the track to trails; otherwise there is nothing to draw.
  const trailsQuery = createQuery(() => ({ ...getAssetGoproTrailsQuery(assetId), enabled: !!trails }));
  const trailFeatures = $derived(trails && trailsQuery.data ? getTrailFeatures(trailsQuery.data) : undefined);

  // Follows the map style like Immich's own map: dark only when the user allows dark maps.
  const isDark = $derived($mapSettings.allowDarkMode && themeManager.value === Theme.Dark);
  const styleUrl = $derived(isDark ? query.data.map.darkStyle : query.data.map.lightStyle);
  // MapLibre needs plain colours; these are the design's dark colours and Immich's primary colours.
  const colors = $derived(
    isDark
      ? { casing: '#0a0a0a', track: '#536c8f', played: '#accbfa' }
      : { casing: '#ffffff', track: '#97a0d6', played: '#4250af' },
  );

  const line = $derived(getTrackLine(track));
  const bounds = $derived(getTrackBounds(track));
  const time = $derived(goproManager.getTime(assetId) ?? 0);
  const current = $derived(getTrackPoint(track, time));
  const played = $derived(getPlayedLine(line, track, time));
  const trailPaint = $derived(getTrailPaint(isDark));
  const currentLabel = $derived(
    current ? [getTrailLabelAt($t, trails, time), `${Math.round(current.speed)} km/h`].filter(Boolean).join(' · ') : '',
  );
  const ALIGN = { start: 'left-0', center: 'left-1/2 -translate-x-1/2', end: 'right-0' };
  const currentAlign = $derived(current ? ALIGN[getLabelAlign(bounds, current.lngLat)] : ALIGN.center);

  const toFeatures = (coordinates: LngLat[]): FeatureCollection<LineString> => ({
    type: 'FeatureCollection',
    features:
      coordinates.length < 2
        ? []
        : [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }],
  });

  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const label = 'rounded-lg border text-xs font-medium whitespace-nowrap';
</script>

<section class="size-full" aria-label={$t('gopro_track_map')}>
  <!-- Built again when the style or the video changes, so the line and the view always start fresh. -->
  {#key `${styleUrl}|${assetId}`}
    <MapLibre
      style={styleUrl}
      class="size-full"
      {bounds}
      fitBoundsOptions={{ padding: 48, maxZoom: 16 }}
      attributionControl={false}
      dragRotate={false}
      pitchWithRotate={false}
      zoomOnDoubleClick={false}
      onload={(map) => {
        map.setMaxZoom(18);
        // Zoom only with the +/− buttons, so wheel and trackpad gestures scroll the panel (user, 2026-12-03).
        map.scrollZoom.disable();
        map.touchZoomRotate.disable();
        map.touchPitch.disable();
      }}
    >
      <NavigationControl position="top-right" showCompass={false} />
      <ScaleControl position="bottom-right" />
      <AttributionControl compact={false} />

      {#if trailFeatures}
        <GeoJSON data={trailFeatures}>
          {#each MAP_STYLE_ORDER as style (style)}
            {const paint = $derived(trailPaint[style])}
            <LineLayer
              filter={['==', ['get', 'style'], style]}
              layout={round}
              paint={{
                'line-color': paint.color,
                'line-width': paint.width,
                'line-opacity': paint.opacity,
                ...(paint.dash && { 'line-dasharray': paint.dash }),
              }}
            />
          {/each}
        </GeoJSON>
      {/if}
      <GeoJSON data={toFeatures(line)}>
        <LineLayer layout={round} paint={{ 'line-color': colors.casing, 'line-width': 8 }} />
        <LineLayer layout={round} paint={{ 'line-color': colors.track, 'line-width': 4 }} />
      </GeoJSON>
      <GeoJSON data={toFeatures(played)}>
        <LineLayer layout={round} paint={{ 'line-color': colors.played, 'line-width': 5.5 }} />
      </GeoJSON>

      <Marker lngLat={line[0]} interactive={false} zIndex={1}>
        <span class="relative block size-3.5 rounded-full border-3 border-primary bg-light-50">
          <span
            class="absolute top-1/2 right-full mr-1.5 -translate-y-1/2 {label} border-primary-200 bg-primary-50 px-1.5 text-primary-900"
          >
            {$t('gopro_track_start')}
          </span>
        </span>
      </Marker>
      <Marker lngLat={line.at(-1) ?? line[0]} interactive={false} zIndex={1}>
        <span class="relative block size-3.5 rounded-[3px] border-3 border-light-50 bg-dark">
          <span
            class="absolute top-1/2 left-full ml-1.5 -translate-y-1/2 {label} border-light-300 bg-light-100 px-1.5 text-dark"
          >
            {$t('gopro_track_end')}
          </span>
        </span>
      </Marker>
      {#if current}
        <Marker lngLat={current.lngLat} interactive={false} zIndex={2}>
          <span class="relative block size-4.5 rounded-full border-4 border-primary bg-white shadow-md">
            <span
              class="absolute bottom-full mb-1.5 {currentAlign} {label} border-light-300 bg-light-100/95 px-2 py-px text-dark tabular-nums"
              data-gopro-track-speed
            >
              {currentLabel}
            </span>
          </span>
        </Marker>
      {/if}
    </MapLibre>
  {/key}
</section>

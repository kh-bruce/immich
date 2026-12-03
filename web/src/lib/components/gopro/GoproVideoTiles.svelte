<script lang="ts">
  import GoproTrailIcon from '#lib/components/gopro/GoproTrailIcon.svelte';
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { TILES_TOP, TILE_MARGIN, getTrailTile } from '#lib/utils/gopro-tiles.ts';
  import { getTrackPoint } from '#lib/utils/gopro-track.ts';
  import type { GoproDataDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiSpeedometer, mdiTerrain } from '@mdi/js';
  import { t } from 'svelte-i18n';

  // The tiles on the video (gopro/PART3.md, step 4.6): the current trail, the speed and the altitude at the
  // playback position, one under the other in the top left corner of the viewer, each turned on and off in the
  // player's settings menu. When the video is narrower than the viewer (a portrait video, a wide window) they
  // sit beside the picture instead of on it (user, 2026-12-04). They stay when the rest of the viewer fades out.
  // In fullscreen they are inside the player, in the corner of the screen; the viewer's top bar is not there.

  interface Props {
    assetId: string;
    data: GoproDataDto;
    fullscreen?: boolean;
  }

  let { assetId, data, fullscreen = false }: Props = $props();

  const time = $derived(goproManager.getTime(assetId) ?? 0);
  const trail = $derived(
    goproManager.tiles.trail && data.trails?.length ? getTrailTile($t, data.trails, time) : undefined,
  );
  const point = $derived(data.track ? getTrackPoint(data.track, time) : undefined);
  const speed = $derived(goproManager.tiles.speed && point ? Math.round(point.speed) : undefined);
  const altitude = $derived(goproManager.tiles.altitude && point ? Math.round(point.altitude) : undefined);

  // The design's pill: dark and see-through, a thin white border, dashed when the trail is unsure.
  const tile =
    'flex items-center gap-2 rounded-full border bg-black/66 py-1 ps-2.5 pe-3 text-sm font-medium text-white';
</script>

<!-- The same numbers are in Action mode; read out 15 times a second they would only be noise. The place is inline,
     so the tiles stay in the corner even without the stylesheet; a long trail name wraps inside the viewer. The
     tiles are dark in both themes, so the trail signs use their colours for a dark background. -->
<div
  class="dark pointer-events-none flex flex-col items-start gap-2"
  style:position="absolute"
  style:top="{fullscreen ? TILE_MARGIN : TILES_TOP}px"
  style:left="{TILE_MARGIN}px"
  style:max-width="calc(100% - {TILE_MARGIN * 2}px)"
  aria-hidden="true"
  data-gopro-tiles
>
  {#if trail}
    <div
      class={[tile, 'max-w-full', trail.unsure ? 'border-dashed border-white/50' : 'border-white/18']}
      data-gopro-tile="trail"
      data-unsure={trail.unsure ? '' : undefined}
    >
      <span class="flex size-4 shrink-0 items-center justify-center">
        <GoproTrailIcon style={trail.style} size={14} />
      </span>
      {#if trail.label}
        <!-- a long name wraps on a narrow screen instead of running off the viewer -->
        <span class="min-w-0 wrap-break-word">{trail.label}</span>
      {:else}
        <!-- unnamed ways and time off the trails: no words, only a dash -->
        <span class="text-white/50">—</span>
      {/if}
    </div>
  {/if}
  {#if speed !== undefined}
    <div class={[tile, 'border-white/18 whitespace-nowrap']} data-gopro-tile="speed">
      <Icon icon={mdiSpeedometer} size="16" class="shrink-0" />
      <!-- room for three digits, so the tile keeps its width while the number changes -->
      <span><span class="inline-block min-w-[3ch] text-end tabular-nums">{speed}</span> km/h</span>
    </div>
  {/if}
  {#if altitude !== undefined}
    <div class={[tile, 'border-white/18 whitespace-nowrap']} data-gopro-tile="altitude">
      <Icon icon={mdiTerrain} size="16" class="shrink-0" />
      <span><span class="inline-block min-w-[4ch] text-end tabular-nums">{altitude}</span> m</span>
    </div>
  {/if}
</div>

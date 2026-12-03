<script lang="ts">
  import GoproMenuToggle from '#lib/components/gopro/GoproMenuToggle.svelte';
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import type { GoproDataDto } from '@immich/sdk';
  import { t } from 'svelte-i18n';

  // The GoPro items of the player's settings menu: the trails on the progress bar (gopro/PART3.md, step 4.5)
  // and the tiles on the video (step 4.6). Each item is there only when the video has what it shows.

  interface Props {
    data: GoproDataDto;
  }

  let { data }: Props = $props();
</script>

{#if data.trails?.length}
  <GoproMenuToggle
    name="trail-bar"
    label={$t('gopro_trail_bar')}
    checked={goproManager.trailBar}
    onChange={(checked) => (goproManager.trailBar = checked)}
  />
  <GoproMenuToggle
    name="tile-trail"
    label={$t('gopro_tile_trail')}
    checked={goproManager.tiles.trail}
    onChange={(checked) => goproManager.setTile('trail', checked)}
  />
{/if}
{#if data.track}
  <GoproMenuToggle
    name="tile-speed"
    label={$t('gopro_tile_speed')}
    checked={goproManager.tiles.speed}
    onChange={(checked) => goproManager.setTile('speed', checked)}
  />
  <GoproMenuToggle
    name="tile-altitude"
    label={$t('gopro_tile_altitude')}
    checked={goproManager.tiles.altitude}
    onChange={(checked) => goproManager.setTile('altitude', checked)}
  />
{/if}

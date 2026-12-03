<script lang="ts">
  import { timeToLoadTheMap } from '#lib/constants.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
  import { delay } from '#lib/utils/asset-utils.ts';
  import type { GoproTrackDto, GoproTrailSegmentDto } from '@immich/sdk';
  import { LoadingSpinner } from '@immich/ui';

  // Loads the map code only when a track is shown, like the location map in DetailPanel.svelte.

  interface Props {
    assetId: string;
    track: GoproTrackDto;
    // the matched trails, for the name next to the current position
    trails: GoproTrailSegmentDto[] | null;
  }

  let { assetId, track, trails }: Props = $props();

  const query = createPreloadedQuery(getPublicConfigQuery);
</script>

{#if query.data.map.enabled}
  <div class="h-90">
    {#await import('#lib/components/gopro/GoproTrackMap.svelte')}
      {#await delay(timeToLoadTheMap) then}
        <div class="flex size-full items-center justify-center">
          <LoadingSpinner />
        </div>
      {/await}
    {:then { default: GoproTrackMap }}
      <GoproTrackMap {assetId} {track} {trails} />
    {/await}
  </div>
{/if}

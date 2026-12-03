<script lang="ts">
  import GoproTrailIcon from '#lib/components/gopro/GoproTrailIcon.svelte';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
  import { getAssetGoproTrailsQuery } from '#lib/queries/gopro.query.ts';
  import { getLegendStyles, getStyleName } from '#lib/utils/gopro-trails.ts';
  import { createQuery } from '@tanstack/svelte-query';
  import { t } from 'svelte-i18n';

  // What the trail colours on the map under it mean; only the kinds that are on this map, and nothing when
  // maps are turned off.

  interface Props {
    assetId: string;
  }

  let { assetId }: Props = $props();

  const config = createPreloadedQuery(getPublicConfigQuery);
  const query = createQuery(() => getAssetGoproTrailsQuery(assetId));
  const styles = $derived(config.data.map.enabled && query.data ? getLegendStyles(query.data) : []);
</script>

{#if styles.length > 0}
  <ul class="flex flex-wrap gap-x-3.5 gap-y-1.5 px-4 pt-3 text-xs text-muted" aria-label={$t('gopro_trail_legend')}>
    {#each styles as style (style)}
      <li class="flex items-center gap-1.5 whitespace-nowrap">
        <GoproTrailIcon {style} size={12} />
        {getStyleName($t, style)}
      </li>
    {/each}
  </ul>
{/if}

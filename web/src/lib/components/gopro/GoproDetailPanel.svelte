<script lang="ts">
  import GoproActionSections from '#lib/components/gopro/GoproActionSections.svelte';
  import GoproUnsupportedNotice from '#lib/components/gopro/GoproUnsupportedNotice.svelte';
  import { getAssetGoproQuery } from '#lib/queries/gopro.query.ts';
  import { AssetTypeEnum, type AssetResponseDto } from '@immich/sdk';
  import { LoadingSpinner, Text } from '@immich/ui';
  import { createQuery } from '@tanstack/svelte-query';
  import { t } from 'svelte-i18n';

  // The detail panel in Action mode (gopro/SPEC.md, section 3). DetailPanel.svelte shows it under its header, in place
  // of the regular info.
  // Kept simple on purpose (user, 2026-12-03): no description field, and one short notice for anything without GoPro data.

  interface Props {
    asset: AssetResponseDto;
  }

  let { asset }: Props = $props();

  const isVideo = $derived(asset.type === AssetTypeEnum.Video);
  const goproQuery = createQuery(() => ({ ...getAssetGoproQuery(asset.id), enabled: isVideo }));
</script>

<!-- Immich's muted gray is 2.6:1 on white, too light for this much small text; this one is over 4.5:1 on the cards. -->
<div class="pt-2 not-dark:[--immich-ui-muted:oklch(52%_0_0)]">
  {#if !isVideo}
    <GoproUnsupportedNotice />
  {:else if goproQuery.isPending}
    <div class="flex justify-center p-8">
      <LoadingSpinner />
    </div>
  {:else if goproQuery.isError}
    <div class="p-4">
      <Text color="danger">{$t('gopro_load_error')}</Text>
    </div>
  {:else if goproQuery.data}
    <div class="pb-10">
      <GoproActionSections {asset} data={goproQuery.data} />
    </div>
  {:else}
    <GoproUnsupportedNotice />
  {/if}
</div>

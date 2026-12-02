<script lang="ts">
  import GoproActionSections from '#lib/components/gopro/GoproActionSections.svelte';
  import GoproActionToggle from '#lib/components/gopro/GoproActionToggle.svelte';
  import GoproUnsupportedNotice from '#lib/components/gopro/GoproUnsupportedNotice.svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { getAssetGoproQuery } from '#lib/queries/gopro.query.ts';
  import { AssetTypeEnum, type AssetResponseDto } from '@immich/sdk';
  import { IconButton, LoadingSpinner, Text } from '@immich/ui';
  import { mdiClose } from '@mdi/js';
  import { createQuery } from '@tanstack/svelte-query';
  import { t } from 'svelte-i18n';

  // The detail panel in Action mode (gopro/SPEC.md, section 3). DetailPanel.svelte shows it in place of the regular info.
  // Kept simple on purpose (user, 2026-12-03): no description field, and one short notice for anything without GoPro data.

  interface Props {
    asset: AssetResponseDto;
  }

  let { asset }: Props = $props();

  const isVideo = $derived(asset.type === AssetTypeEnum.Video);
  const goproQuery = createQuery(() => ({ ...getAssetGoproQuery(asset.id), enabled: isVideo }));
</script>

<section class="relative p-2">
  <div class="flex place-items-center gap-2">
    <IconButton
      icon={mdiClose}
      aria-label={$t('close')}
      onclick={() => assetViewerManager.closeDetailPanel()}
      shape="round"
      color="secondary"
      variant="ghost"
    />
    <p class="text-lg text-immich-fg dark:text-immich-dark-fg">{$t('info')}</p>
    <GoproActionToggle />
  </div>
</section>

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

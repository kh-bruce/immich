<script lang="ts">
  import GoproLazyTrackMap from '#lib/components/gopro/GoproLazyTrackMap.svelte';
  import { GOPRO_ACTION_TOGGLE_ID, goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { getAssetGoproQuery } from '#lib/queries/gopro.query.ts';
  import { getTrackSummary } from '#lib/utils/gopro.ts';
  import { AssetTypeEnum, type AssetResponseDto } from '@immich/sdk';
  import { Button, Text } from '@immich/ui';
  import { mdiRunFast } from '@mdi/js';
  import { createQuery } from '@tanstack/svelte-query';
  import { t } from 'svelte-i18n';

  // "GoPro track" in the regular info panel (gopro/SPEC.md, section 2): the GPS track map and a button that
  // opens Action mode. DetailPanel.svelte hides its own location map while this one is shown.

  interface Props {
    asset: AssetResponseDto;
    onTrackChange?: (hasTrack: boolean) => void;
  }

  let { asset, onTrackChange }: Props = $props();

  const isVideo = $derived(asset.type === AssetTypeEnum.Video);
  const goproQuery = createQuery(() => ({ ...getAssetGoproQuery(asset.id), enabled: isVideo }));
  const data = $derived(isVideo ? goproQuery.data : undefined);

  // This button goes away with the regular info, so the focus moves to the one that turns the mode off again.
  const openActionMode = () => {
    document.querySelector<HTMLElement>(`#${GOPRO_ACTION_TOGGLE_ID}`)?.focus();
    goproManager.toggleActionMode();
  };

  // While a video's data loads, keep the location map hidden so it does not flash in and out again.
  $effect(() => onTrackChange?.(isVideo && (goproQuery.isPending || !!data?.track)));
</script>

{#if data?.track}
  <section class="pt-4 pb-6" data-gopro-track-panel>
    <div class="flex items-baseline justify-between gap-2 px-4 pb-3">
      <Text size="small" color="muted">{$t('gopro_track_title')}</Text>
      <Text size="small" color="muted" class="tabular-nums">{getTrackSummary(data)}</Text>
    </div>
    <GoproLazyTrackMap assetId={asset.id} track={data.track} trails={data.trails} />
    <div class="px-4 pt-4">
      <Button fullWidth shape="semi-round" leadingIcon={mdiRunFast} onclick={openActionMode}>
        {$t('gopro_open_action_mode')}
      </Button>
      <p class="pt-2 text-center text-sm text-muted">{$t('gopro_open_action_mode_hint')}</p>
    </div>
  </section>
{/if}

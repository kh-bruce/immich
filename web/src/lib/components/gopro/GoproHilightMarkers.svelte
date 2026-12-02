<script lang="ts">
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { getAssetGoproQuery } from '#lib/queries/gopro.query.ts';
  import { HILIGHT_COLOR, formatClock } from '#lib/utils/gopro.ts';
  import { createQuery } from '@tanstack/svelte-query';
  import { t } from 'svelte-i18n';

  // HiLight bookmarks above the video time bar (gopro/SPEC.md, section 1). VideoNativeViewer.svelte places this
  // inside the media controller, so the bookmarks hide together with the other controls.

  interface Props {
    assetId: string;
  }

  let { assetId }: Props = $props();

  const goproQuery = createQuery(() => getAssetGoproQuery(assetId));

  const markers = $derived.by(() => {
    const data = goproQuery.data;
    if (!data || data.duration <= 0) {
      return [];
    }
    return data.hilights
      .map(({ time }) => time / 1000)
      .filter((seconds) => seconds <= data.duration)
      .map((seconds) => ({ seconds, percent: (seconds / data.duration) * 100, clock: formatClock(seconds) }));
  });
</script>

{#if markers.length > 0}
  <div class="relative mx-2 h-5" data-gopro-hilight-markers>
    {#each markers as marker, index (index)}
      <button
        type="button"
        class="absolute bottom-0 flex h-5 w-6 -translate-x-1/2 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-white"
        style:left="{marker.percent}%"
        aria-label={$t('gopro_hilight_jump', { values: { time: marker.clock } })}
        title="HiLight {marker.clock}"
        onclick={() => goproManager.seek(assetId, marker.seconds)}
      >
        <svg
          width="14"
          height="18"
          viewBox="5 3 14 18"
          aria-hidden="true"
          class="drop-shadow-[0_0_1px_rgba(0,0,0,0.8)]"
        >
          <path fill={HILIGHT_COLOR} d="M17,3H7A2,2 0 0,0 5,5V21L12,18L19,21V5C19,3.89 18.1,3 17,3Z" />
        </svg>
      </button>
    {/each}
  </div>
{/if}

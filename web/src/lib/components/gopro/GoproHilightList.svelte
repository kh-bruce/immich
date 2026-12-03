<script lang="ts">
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { getTrailLabelAt } from '#lib/utils/gopro-trails.ts';
  import { HILIGHT_COLOR, formatClock, getSpeedAt } from '#lib/utils/gopro.ts';
  import type { GoproDataDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiBookmark } from '@mdi/js';
  import { t } from 'svelte-i18n';

  interface Props {
    assetId: string;
    data: GoproDataDto;
  }

  let { assetId, data }: Props = $props();

  // A row is marked while playback is within this many seconds of its HiLight.
  const NEAR_SECONDS = 1.5;

  const now = $derived(goproManager.getTime(assetId));

  const rows = $derived(
    data.hilights.map(({ time }) => {
      const seconds = time / 1000;
      const speed = getSpeedAt(data, seconds);
      const detail = [
        getTrailLabelAt($t, data.trails, seconds),
        speed === undefined ? undefined : `${Math.round(speed)} km/h`,
      ].filter(Boolean);
      return { seconds, clock: formatClock(seconds), detail: detail.join(' · ') };
    }),
  );
</script>

{#if rows.length === 0}
  <p class="px-4 pb-4 text-sm text-muted">{$t('gopro_hilight_none')}</p>
{:else}
  <ol class="px-2">
    {#each rows as row, index (index)}
      {const near = $derived(now !== undefined && Math.abs(now - row.seconds) < NEAR_SECONDS)}
      <li>
        <button
          type="button"
          class="flex min-h-12 w-full items-center gap-4 rounded-xl px-2 py-1.5 text-start transition-colors hover:bg-subtle/50 {near
            ? 'bg-logo-yellow/15'
            : ''}"
          aria-label={$t('gopro_hilight_jump', { values: { time: row.clock } })}
          aria-current={near ? 'time' : undefined}
          onclick={() => goproManager.seek(assetId, row.seconds)}
        >
          <Icon icon={mdiBookmark} size="20" color={HILIGHT_COLOR} class="ms-1 shrink-0" />
          <span class="w-12 shrink-0 font-medium tabular-nums">{row.clock}</span>
          {#if row.detail}
            <span class="min-w-0 flex-1 text-sm wrap-break-word text-muted tabular-nums">{row.detail}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ol>
  <p class="px-4 pt-1 pb-4 text-xs text-muted">{$t('gopro_hilight_hint')}</p>
{/if}

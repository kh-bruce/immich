<script lang="ts">
  import GoproTrailIcon from '#lib/components/gopro/GoproTrailIcon.svelte';
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { getAssetGoproTrailsQuery } from '#lib/queries/gopro.query.ts';
  import { getSegmentIndexAt, getTrailDataDay, getTrailRows } from '#lib/utils/gopro-trails.ts';
  import { GoproTrailConfidence, type GoproTrailSegmentDto } from '@immich/sdk';
  import { createQuery } from '@tanstack/svelte-query';
  import { t, type Translations } from 'svelte-i18n';

  // "Whistler trails" in the track section of Action mode (gopro/SPEC.md, section 4). The row playing now is
  // marked; a click jumps to the start of the row. Unnamed ways and time off the trails are gray rows with
  // no name (user, 2026-12-03).

  interface Props {
    assetId: string;
    segments: GoproTrailSegmentDto[];
  }

  let { assetId, segments }: Props = $props();

  // The trail map tells which day the trail data is from, for the source line under the list.
  const query = createQuery(() => getAssetGoproTrailsQuery(assetId));
  const date = $derived(query.data ? getTrailDataDay(query.data) : undefined);

  const rows = $derived(getTrailRows($t, segments));
  const active = $derived(getSegmentIndexAt(segments, goproManager.getTime(assetId) ?? 0));

  // Only a match that is not sure gets a label (user, 2026-12-04). Immich's warning and danger scales turn
  // over in dark mode.
  const CONFIDENCE: Partial<Record<GoproTrailConfidence, { key: Translations; class: string }>> = {
    [GoproTrailConfidence.Medium]: {
      key: 'gopro_trail_confidence_medium',
      class: 'border-warning-200 bg-warning-50 text-warning-900',
    },
    [GoproTrailConfidence.Low]: {
      key: 'gopro_trail_confidence_low',
      class: 'border-danger-200 bg-danger-50 text-danger-900',
    },
  };
</script>

<p class="px-4 pt-4 pb-1 text-sm text-muted">{$t('gopro_trail_title')}</p>
<ol class="px-2" data-gopro-trail-list>
  {#each rows as row, index (index)}
    {const isActive = $derived(index === active)}
    <li>
      <button
        type="button"
        class="flex w-full gap-3 rounded-xl border text-start transition-colors {isActive
          ? 'border-primary-200 bg-primary-50'
          : 'border-transparent hover:bg-subtle/50'} {row.named
          ? 'items-start px-2 py-2.5'
          : 'min-h-11 items-center px-2 py-1.5 text-sm text-muted'}"
        aria-current={isActive ? 'time' : undefined}
        aria-label={row.named ? undefined : $t('gopro_trail_jump', { values: { detail: row.detail } })}
        onclick={() => goproManager.seek(assetId, row.start)}
      >
        <span class="flex size-6 shrink-0 items-center justify-center">
          <GoproTrailIcon style={row.named ? row.style : 'gap'} />
        </span>
        {#if row.named}
          {const confidence = $derived(row.confidence ? CONFIDENCE[row.confidence] : undefined)}
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="flex items-start justify-between gap-2">
              <span class="min-w-0 font-medium wrap-break-word">{row.name}</span>
              {#if confidence}
                <span class="shrink-0 rounded-lg border px-2 text-xs/5 font-medium {confidence.class}">
                  {$t(confidence.key)}
                </span>
              {/if}
            </span>
            <span class="text-sm text-muted tabular-nums">{row.detail}</span>
            {#if row.alternatives}
              <span class="text-sm text-danger-700">
                {$t('gopro_trail_alternatives', { values: { names: row.alternatives } })}
              </span>
            {/if}
          </span>
        {:else}
          <span class="min-w-0 flex-1 tabular-nums">{row.detail}</span>
        {/if}
      </button>
    </li>
  {/each}
</ol>
{#if date}
  <p class="px-4 pt-2 text-xs text-muted">{$t('gopro_trail_source', { values: { date } })}</p>
{/if}

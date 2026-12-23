<script lang="ts">
  import GoproEventIcon from '#lib/components/gopro/GoproEventIcon.svelte';
  import GoproSearchSlider from '#lib/components/gopro/GoproSearchSlider.svelte';
  import SearchButton from '#lib/components/shared-components/search-bar/SearchButton.svelte';
  import FormatMessage from '#lib/elements/FormatMessage.svelte';
  import { searchManager } from '#lib/managers/search-manager.svelte.ts';
  import { getSearchStatisticsQuery } from '#lib/queries/search.query.ts';
  import {
    GOPRO_SEARCH_EVENTS,
    GOPRO_SLIDERS,
    formatG,
    formatKm,
    formatKmh,
    formatMetres,
    formatSeconds,
    getGoproCountDtos,
    getStatisticsDto,
    type GoproCountKey,
  } from '#lib/utils/gopro-search.ts';
  import { HILIGHT_COLOR } from '#lib/utils/gopro.ts';
  import { Icon, Text } from '@immich/ui';
  import { mdiBookmark } from '@mdi/js';
  import { createQuery, keepPreviousData } from '@tanstack/svelte-query';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';

  // The GoPro filter of the search menu (gopro/SPEC.md section 5, gopro/PART3.md step 5, design `Search`):
  // HiLight and GPS track, the four events of 「影片裡有」 with the sliders of air and impact, and the minimum top
  // speed, distance and descent. The counts follow every change, so it shows how many videos are left before
  // searching.

  const COUNT_DELAY_MS = 250;

  const gopro = $derived(searchManager.filter.gopro);

  // The sliders of air and impact start at 0.5 s and 6.5 G each time this opens, unless that condition is selected:
  // a search keeps its own values.
  onMount(() => {
    const { gopro } = searchManager.filter;
    if (!gopro.events.airtime) {
      gopro.minAirtime = GOPRO_SLIDERS.airtime.start;
    }
    if (!gopro.events.impact) {
      gopro.minImpact = GOPRO_SLIDERS.impact.start;
    }
  });

  // One count for the search as it is now and one for each button with the button on; they go out together.
  // `undefined` when the search cannot be counted, e.g. a smart search.
  const base = $derived(getStatisticsDto(searchManager.getQuery()));
  const dtos = $derived(base ? getGoproCountDtos(base, gopro) : undefined);

  // The server counts once the conditions rest for a moment, not at every step of a slider.
  // svelte-ignore state_referenced_locally
  let countedDtos = $state.raw(dtos);
  $effect(() => {
    const next = dtos;
    const timer = setTimeout(() => (countedDtos = next), COUNT_DELAY_MS);
    return () => clearTimeout(timer);
  });

  const createCount = (key: GoproCountKey) =>
    createQuery(() => ({
      ...getSearchStatisticsQuery(countedDtos?.[key] ?? {}),
      enabled: !!countedDtos,
      // the old number stays while a slider moves, so the numbers change without blinking
      placeholderData: keepPreviousData,
    }));
  const counts: Record<GoproCountKey, ReturnType<typeof createCount>> = {
    total: createCount('total'),
    hilight: createCount('hilight'),
    crash: createCount('crash'),
    airtime: createCount('airtime'),
    impact: createCount('impact'),
    loud: createCount('loud'),
  };
  const getCount = (key: GoproCountKey) => (base ? counts[key].data : undefined);
  const total = $derived(getCount('total'));

  const anyText = $derived($t('gopro_search_any'));
</script>

{#snippet count(key: GoproCountKey)}
  <!-- room for three digits, so the button keeps its width while the count changes -->
  <span class="inline-block min-w-[3ch] text-end tabular-nums opacity-70" data-gopro-count={key}>
    {getCount(key) ?? ''}
  </span>
{/snippet}

<div id="gopro-selection" data-gopro-search>
  <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-5">
    <Text fontWeight="medium">{$t('gopro_search_heading')}</Text>
    {#if base}
      <p
        class={['text-sm', total === undefined && 'invisible']}
        aria-live="polite"
        data-gopro-count="total"
        data-count={total}
      >
        <FormatMessage key="gopro_search_count" values={{ count: total ?? 0 }}>
          {#snippet children({ message })}
            <b class="tabular-nums">{message}</b>
          {/snippet}
        </FormatMessage>
      </p>
    {/if}
  </div>

  <div class="flex flex-wrap gap-2">
    <SearchButton
      checked
      active={gopro.hasHilight}
      aria-pressed={gopro.hasHilight}
      data-gopro-filter="hilight"
      onclick={() => (gopro.hasHilight = !gopro.hasHilight)}
    >
      <span class="flex items-center gap-1.5">
        <Icon icon={mdiBookmark} size="16" color={HILIGHT_COLOR} class="shrink-0" />
        {$t('gopro_search_hilight')}
        {@render count('hilight')}
      </span>
    </SearchButton>
    <SearchButton
      checked
      active={gopro.hasTrack}
      aria-pressed={gopro.hasTrack}
      data-gopro-filter="track"
      onclick={() => (gopro.hasTrack = !gopro.hasTrack)}
    >
      {$t('gopro_search_track')}
    </SearchButton>
  </div>
  <Text size="small" color="muted" class="pt-2">{$t('gopro_search_hilight_note')}</Text>

  <Text fontWeight="medium" class="pt-5 pb-3">{$t('gopro_search_events')}</Text>
  <div class="flex flex-wrap gap-2">
    {#each GOPRO_SEARCH_EVENTS as kind (kind)}
      <SearchButton
        checked
        active={gopro.events[kind]}
        aria-pressed={gopro.events[kind]}
        data-gopro-filter={kind}
        onclick={() => (gopro.events[kind] = !gopro.events[kind])}
      >
        <span class="flex items-center gap-1.5">
          <GoproEventIcon {kind} size={16} />
          {$t(`gopro_sensor_kind_${kind}`)}
          {@render count(kind)}
        </span>
      </SearchButton>
    {/each}
  </div>
  <div class="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-8 gap-y-4 pt-4">
    <GoproSearchSlider
      name="airtime"
      label={$t('gopro_search_min_airtime')}
      valueText={formatSeconds($t, gopro.minAirtime)}
      {...GOPRO_SLIDERS.airtime}
      bind:value={gopro.minAirtime}
      selected={gopro.events.airtime}
      oninput={() => (gopro.events.airtime = true)}
    />
    <GoproSearchSlider
      name="impact"
      label={$t('gopro_search_min_impact')}
      valueText={formatG(gopro.minImpact)}
      {...GOPRO_SLIDERS.impact}
      bind:value={gopro.minImpact}
      selected={gopro.events.impact}
      oninput={() => (gopro.events.impact = true)}
    />
  </div>
  <Text size="small" color="muted" class="pt-3">
    {$t('gopro_search_events_note', {
      values: {
        seconds: formatSeconds($t, GOPRO_SLIDERS.airtime.start),
        g: formatG(GOPRO_SLIDERS.impact.start),
      },
    })}
  </Text>

  <div class="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-x-8 gap-y-4 pt-5">
    <GoproSearchSlider
      name="speed"
      label={$t('gopro_search_min_speed')}
      valueText={gopro.minSpeed > 0 ? formatKmh(gopro.minSpeed) : anyText}
      {...GOPRO_SLIDERS.speed}
      bind:value={gopro.minSpeed}
      selected={gopro.minSpeed > 0}
    />
    <GoproSearchSlider
      name="distance"
      label={$t('gopro_search_min_distance')}
      valueText={gopro.minDistance > 0 ? formatKm(gopro.minDistance) : anyText}
      {...GOPRO_SLIDERS.distance}
      bind:value={gopro.minDistance}
      selected={gopro.minDistance > 0}
    />
    <GoproSearchSlider
      name="descent"
      label={$t('gopro_search_min_descent')}
      valueText={gopro.minDescent > 0 ? formatMetres(gopro.minDescent) : anyText}
      {...GOPRO_SLIDERS.descent}
      bind:value={gopro.minDescent}
      selected={gopro.minDescent > 0}
    />
  </div>
</div>

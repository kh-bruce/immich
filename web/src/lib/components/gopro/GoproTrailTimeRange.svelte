<script lang="ts">
  import '#lib/components/asset-viewer/immich-time-range.ts';
  import GoproTrailIcon from '#lib/components/gopro/GoproTrailIcon.svelte';
  import {
    getTrailBarBackground,
    getTrailBarPieceAt,
    getTrailBarPieces,
    getTrailLabel,
    isNamedSegment,
  } from '#lib/utils/gopro-trails.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import { GoproTrailConfidence, type GoproTrailSegmentDto } from '@immich/sdk';
  import 'media-chrome/media-preview-time-display';
  import { t } from 'svelte-i18n';

  // The progress bar in trail mode (gopro/PART3.md, step 4.5): the trails of the video in their difficulty
  // colours, the played part bright and the rest dim, 10 px thick where Immich's bar has 3.5 px. Hovering it shows the
  // trail under the pointer above the time. Immich's own time range still does the seeking: its track is made
  // see-through and this bar is drawn under it, in the same place.

  interface Props {
    segments: GoproTrailSegmentDto[];
    // seconds; the segments and the HiLights are placed on the GoPro data's duration
    duration: number;
  }

  let { segments, duration }: Props = $props();

  let wrapper = $state<HTMLElement>();
  let range = $state<HTMLElement>();
  // where media-chrome draws the track, relative to the wrapper
  let track = $state<{ left: number; top: number; width: number; height: number }>();
  // the part of the track left of the thumb; follows the thumb while it is dragged, before the video seeks
  let played = $state(0);
  // the time under the pointer, which media-chrome puts on the range while the pointer is over it
  let previewTime = $state<number>();
  let hovering = $state(false);

  const pieces = $derived(getTrailBarPieces(segments, duration));
  const hovered = $derived(hovering && previewTime !== undefined ? getTrailBarPieceAt(pieces, previewTime) : undefined);
  const hoveredSegment = $derived(hovered?.segment && isNamedSegment(hovered.segment) ? hovered.segment : undefined);

  $effect(() => {
    const element = range;
    if (!element) {
      return;
    }
    const read = () => {
      const text = element.getAttribute('mediapreviewtime');
      const value = text === null || text === '' ? NaN : Number(text);
      previewTime = Number.isFinite(value) ? value : undefined;
    };
    // The range is a slider with its own role inside; it only needs to know when the pointer is over it.
    const enter = () => (hovering = true);
    const leave = () => (hovering = false);
    const observer = new MutationObserver(read);
    observer.observe(element, { attributes: true, attributeFilter: ['mediapreviewtime'] });
    element.addEventListener('pointerenter', enter);
    element.addEventListener('pointerleave', leave);
    read();
    return () => {
      observer.disconnect();
      element.removeEventListener('pointerenter', enter);
      element.removeEventListener('pointerleave', leave);
    };
  });

  // The bar is drawn exactly over the range's own (see-through) track, wherever its padding puts it.
  $effect(() => {
    const outer = wrapper;
    const inner = range?.shadowRoot?.querySelector('#track');
    if (!outer || !range || !inner) {
      return;
    }
    const measure = () => {
      const box = outer.getBoundingClientRect();
      const rect = inner.getBoundingClientRect();
      track = { left: rect.left - box.left, top: rect.top - box.top, width: rect.width, height: rect.height };
    };
    const observer = new ResizeObserver(measure);
    observer.observe(range);
    observer.observe(inner);
    measure();
    return () => observer.disconnect();
  });

  // Like the trail list, a sure match needs no label (user, 2026-12-04).
  const CONFIDENCE = {
    [GoproTrailConfidence.Medium]: { key: 'gopro_trail_confidence_medium', class: 'text-[#ffeedd]' },
    [GoproTrailConfidence.Low]: { key: 'gopro_trail_confidence_low', class: 'text-[#f9b5b5]' },
  } as const;

  const getConfidence = (segment: GoproTrailSegmentDto) =>
    segment.confidence === GoproTrailConfidence.Medium || segment.confidence === GoproTrailConfidence.Low
      ? CONFIDENCE[segment.confidence]
      : undefined;

  const getDetail = (segment: GoproTrailSegmentDto) => {
    const times = `${formatClock(segment.start)}–${formatClock(segment.end)}`;
    if (segment.confidence !== GoproTrailConfidence.Low || segment.alternatives.length === 0) {
      return times;
    }
    const names = segment.alternatives.join($t('gopro_trail_list_separator'));
    return `${$t('gopro_trail_alternatives', { values: { names } })} · ${times}`;
  };
</script>

<!-- The two positions that place the bar are inline, so the bar lines up even without the stylesheet. -->
<div bind:this={wrapper} class="w-full" style:position="relative" data-gopro-trail-bar>
  {#if track}
    <div
      class="pointer-events-none"
      style:position="absolute"
      style:left="{track.left}px"
      style:top="{track.top}px"
      style:width="{track.width}px"
      style:height="{track.height}px"
      aria-hidden="true"
      data-gopro-trail-bar-track
    >
      {#each pieces as piece, index (index)}
        {const background = $derived(getTrailBarBackground(piece.style))}
        {const fill = $derived(Math.min(1, Math.max(0, (played * duration - piece.start) / (piece.end - piece.start))))}
        <span
          class="absolute inset-y-0 overflow-hidden rounded-[2px]"
          style:left="calc({piece.left}% + 1px)"
          style:width="max(1px, calc({piece.width}% - 2px))"
          data-gopro-trail-piece={piece.style}
        >
          <span class="absolute inset-0 opacity-45" style:background></span>
          <span class="absolute inset-y-0 left-0" style:width="{fill * 100}%" style:background data-gopro-trail-played
          ></span>
        </span>
      {/each}
      {#if hovered && hovered.style !== 'unknown'}
        <span
          class="absolute inset-y-[-3px] rounded-[3px] border border-white"
          style:left="{hovered.left}%"
          style:width="{hovered.width}%"
          data-gopro-trail-hover
        ></span>
      {/if}
    </div>
  {/if}

  <immich-time-range
    bind:this={range}
    class="h-8 w-full rounded-lg px-2 pb-3 outline-none"
    style:--media-control-hover-background="none"
    style:--media-range-track-height="10px"
    style:--media-range-track-background="transparent"
    style:--media-range-bar-color="transparent"
    style:--media-time-range-buffered-color="transparent"
    style:--media-range-thumb-opacity="1"
    style:--media-range-thumb-width="14px"
    style:--media-range-thumb-height="14px"
    onrangeupdate={(event: Event) => (played = (event as CustomEvent<number>).detail)}
  >
    {#if hovered && hoveredSegment}
      {const confidence = $derived(getConfidence(hoveredSegment))}
      <div
        slot="preview"
        class="mb-1 rounded-lg border border-[#404040] bg-[#212121]/95 px-2.5 py-1.5 text-start text-xs/normal whitespace-nowrap text-[#e5e7eb]"
        data-gopro-trail-preview
      >
        <div class="flex items-center gap-1.5">
          <GoproTrailIcon style={hovered.style === 'unknown' ? 'none' : hovered.style} size={12} />
          <span class="font-medium">{getTrailLabel($t, hoveredSegment)}</span>
          {#if confidence}
            <span class={confidence.class}>· {$t(confidence.key)}</span>
          {/if}
        </div>
        <div class="text-[#99a1af] tabular-nums">{getDetail(hoveredSegment)}</div>
      </div>
    {/if}
    <media-preview-time-display slot="preview"></media-preview-time-display>
  </immich-time-range>
</div>

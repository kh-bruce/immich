<script lang="ts">
  import type { TrailStyle } from '#lib/utils/gopro-trails.ts';

  // The usual trail signs: green circle, blue square, black diamond, two narrower diamonds as wide as one
  // (Double Black), a red triangle with a thick border (Pro Line), a dashed line for lifts, and a hollow
  // circle for a named trail without a difficulty. The design's colours in dark mode, darker ones in light.

  interface Props {
    style: TrailStyle | 'gap';
    size?: number;
  }

  let { style, size = 14 }: Props = $props();

  const black = 'fill-[#262626] dark:fill-[#9a9a9a]';
</script>

{#if style === 'lift'}
  <svg width={size * 1.5} height={size / 2} viewBox="0 0 18 6" aria-hidden="true" data-trail-icon={style}>
    <line
      x1="0"
      y1="3"
      x2="18"
      y2="3"
      class="stroke-[#6a7282] dark:stroke-[#99a1af]"
      stroke-width="1.5"
      stroke-dasharray="5 3"
    />
  </svg>
{:else if style === 'gap'}
  <svg width={size} height="2" viewBox="0 0 14 2" aria-hidden="true" data-trail-icon={style}>
    <rect width="14" height="2" rx="1" class="fill-[#d1d5dc] dark:fill-[#4a5565]" />
  </svg>
{:else}
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" data-trail-icon={style}>
    {#if style === 'green'}
      <circle cx="6" cy="6" r="5" class="fill-[#2f9a5a] dark:fill-[#3fae6a]" />
    {:else if style === 'blue'}
      <rect x="1" y="1" width="10" height="10" class="fill-[#3b6fd8] dark:fill-[#5b8def]" />
    {:else if style === 'black'}
      <polygon points="6,0.5 11.5,6 6,11.5 0.5,6" class={black} />
    {:else if style === 'double-black'}
      <polygon points="3,0.5 5.75,6 3,11.5 0.25,6" class={black} />
      <polygon points="9,0.5 11.75,6 9,11.5 6.25,6" class={black} />
    {:else if style === 'pro'}
      <polygon
        points="6,1.4 11,10.1 1,10.1"
        class="fill-[#dc2626] stroke-[#262626] dark:fill-[#ef4444] dark:stroke-[#9a9a9a]"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
    {:else}
      <circle cx="6" cy="6" r="4" fill="none" class="stroke-[#9ca3af] dark:stroke-[#6a7282]" stroke-width="1.5" />
    {/if}
  </svg>
{/if}

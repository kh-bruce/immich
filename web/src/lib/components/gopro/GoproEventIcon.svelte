<script lang="ts">
  import { EVENT_COLORS, type GoproEventKind } from '#lib/utils/gopro-sensors.ts';
  import { Icon } from '@immich/ui';
  import { mdiFlash, mdiShieldAlert, mdiVolumeHigh } from '@mdi/js';

  // The icon of a kind of sensor event, in its colour.

  interface Props {
    kind: GoproEventKind;
    /** Pixels. */
    size: number;
    /** Gray instead of its colour. */
    muted?: boolean;
  }

  let { kind, size, muted = false }: Props = $props();

  const ICONS = { impact: mdiFlash, loud: mdiVolumeHigh, crash: mdiShieldAlert };

  const colorClass = $derived(muted ? 'text-muted' : EVENT_COLORS[kind].icon);
</script>

{#if kind === 'airtime'}
  <!-- The design's own drawing for air: a rider in the air over the arc of the jump. mdi has none. -->
  <svg
    width={size}
    height={size}
    class="shrink-0 {colorClass}"
    viewBox="0 0 24 24"
    aria-hidden="true"
    data-gopro-air-icon
  >
    <path
      d="M2.5,20C5.5,9.5 18.5,9.5 21.5,20"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
    />
    <circle cx="12" cy="7" r="3" fill="currentColor" />
  </svg>
{:else}
  <Icon icon={ICONS[kind]} size={String(size)} class="shrink-0 {colorClass}" />
{/if}

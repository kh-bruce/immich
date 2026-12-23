<script lang="ts">
  import GoproEventIcon from '#lib/components/gopro/GoproEventIcon.svelte';
  import {
    EVENT_COLORS,
    EVENT_KINDS,
    getEventButtonLabel,
    getEventMarks,
    type GoproEvent,
    type GoproEventLists,
    type MarkState,
  } from '#lib/utils/gopro-sensors.ts';
  import { formatClock } from '#lib/utils/gopro.ts';
  import { t } from 'svelte-i18n';

  // All sensor events on one time axis, a lane per kind, with a line at the playback position. It is as high for
  // 50 events as for one. A click anywhere in a lane jumps to the nearest event of that lane.

  interface Props {
    lists: GoproEventLists;
    time: number;
    /** Seconds. */
    duration: number;
    onJump: (event: GoproEvent) => void;
  }

  let { lists, time, duration, onJump }: Props = $props();

  const played = $derived(duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0);

  // The marks that are over have the colour of their kind, the next one stands out, the ones after it are dim.
  const getMarkClass = (state: MarkState, color: string) => {
    switch (state) {
      case 'live': {
        return `h-6 w-1.5 ${color}`;
      }
      case 'done': {
        return `h-4 w-[3px] ${color}`;
      }
      case 'next': {
        return 'h-4 w-[3px] text-dark';
      }
      case 'later': {
        return 'h-4 w-[3px] text-dark/50';
      }
    }
  };
</script>

<!-- Time runs from left to right in every language, like the progress bar of the player. -->
<div class="mt-2 rounded-2xl border border-light-200 bg-light-100 p-3" dir="ltr" data-gopro-event-timeline>
  {#each EVENT_KINDS as kind (kind)}
    <div class="flex items-center gap-2.5">
      <GoproEventIcon {kind} size={18} muted={lists[kind].length === 0} />
      <div class="relative h-8 min-w-0 flex-1" data-gopro-event-lane={kind}>
        <span class="absolute inset-x-0 top-1/2 h-px bg-light-300"></span>
        {#each getEventMarks(lists[kind], time, duration) as mark (mark.event.index)}
          <button
            type="button"
            class="group absolute inset-y-0 rounded-sm outline-offset-1 focus-visible:outline-2 focus-visible:outline-primary"
            style:left="{mark.left}%"
            style:width="{mark.width}%"
            aria-label={getEventButtonLabel($t, mark.event)}
            title={getEventButtonLabel($t, mark.event)}
            aria-current={mark.state === 'live' ? 'true' : undefined}
            data-mark={mark.state}
            onclick={() => onJump(mark.event)}
          >
            <span
              class="absolute top-1/2 -translate-1/2 rounded-full bg-current group-hover:h-6 group-hover:w-1.5 {getMarkClass(
                mark.state,
                EVENT_COLORS[kind].icon,
              )}"
              style:left="{mark.position}%"
            ></span>
          </button>
        {/each}
        <span
          class="pointer-events-none absolute inset-y-0 w-px bg-primary"
          style:left="{played}%"
          data-gopro-event-playhead
        ></span>
      </div>
    </div>
  {/each}
  <div class="flex justify-between ps-7 text-xs text-muted tabular-nums">
    <span>{formatClock(0)}</span>
    <span>{formatClock(duration)}</span>
  </div>
</div>

<script lang="ts">
  import { goproManager, type GoproSectionKey } from '#lib/managers/gopro-manager.svelte.ts';
  import { Icon } from '@immich/ui';
  import { mdiChevronDown } from '@mdi/js';
  import type { Snippet } from 'svelte';
  import { slide } from 'svelte/transition';

  interface Props {
    key: GoproSectionKey;
    icon: string;
    iconColor?: string;
    title: string;
    summary?: string;
    children?: Snippet;
  }

  let { key, icon, iconColor, title, summary, children }: Props = $props();

  const open = $derived(goproManager.isOpen(key));
  const bodyId = $derived(`gopro-section-${key}`);
  // A summary that does not fit next to the title moves under it; if it still does not fit, it wraps after a " · ".
  // Never cut off.
  const summaryParts = $derived(summary ? summary.split(' · ') : []);
</script>

<section class="border-t border-light-200" data-gopro-section={key}>
  <button
    type="button"
    class="flex min-h-14 w-full items-center gap-4 px-4 text-start transition-colors hover:bg-subtle/50"
    aria-expanded={open}
    aria-controls={bodyId}
    onclick={() => goproManager.toggleSection(key)}
  >
    <Icon {icon} size="24" class="shrink-0" color={iconColor} />
    <span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 py-2">
      <span class="shrink-0 font-medium">{title}</span>
      <span class="flex min-w-0 flex-wrap gap-x-1 text-sm text-muted">
        {#each summaryParts as part, index (index)}
          <!-- The space after the dot keeps the text readable; on screen the gap spaces the parts. -->
          <span class="whitespace-nowrap">{part}{index < summaryParts.length - 1 ? ' · ' : ''}</span>
        {/each}
      </span>
    </span>
    <Icon
      icon={mdiChevronDown}
      size="24"
      class="shrink-0 text-muted transition-transform duration-200 {open ? 'rotate-180' : ''}"
    />
  </button>
  {#if open && children}
    <div id={bodyId} transition:slide={{ duration: 200 }}>
      {@render children()}
    </div>
  {/if}
</section>

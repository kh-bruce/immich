<script lang="ts">
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { IconButton } from '@immich/ui';
  import { mdiRunFast } from '@mdi/js';
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';

  let container: HTMLElement | undefined = $state();

  const on = $derived(goproManager.actionMode);

  onMount(() => {
    // Turning the mode on or off swaps the panel and this button with it, so put the focus back.
    if (goproManager.takeToggleFocus()) {
      container?.querySelector('button')?.focus();
    }
  });
</script>

<span class="ms-auto" bind:this={container}>
  <IconButton
    icon={mdiRunFast}
    shape="round"
    color={on ? 'primary' : 'secondary'}
    variant={on ? 'filled' : 'ghost'}
    class={on ? '' : 'bg-subtle'}
    aria-label={$t('gopro_action_mode')}
    aria-pressed={on}
    title={on ? $t('gopro_action_mode_off') : $t('gopro_action_mode_on')}
    onclick={() => goproManager.toggleActionMode({ keepFocus: true })}
  />
</span>

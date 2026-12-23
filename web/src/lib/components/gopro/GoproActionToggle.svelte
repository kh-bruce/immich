<script lang="ts">
  import { GOPRO_ACTION_TOGGLE_ID, goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import { IconButton } from '@immich/ui';
  import { mdiRunFast } from '@mdi/js';
  import { t } from 'svelte-i18n';

  const on = $derived(goproManager.actionMode);
</script>

<span class="ms-auto">
  <IconButton
    id={GOPRO_ACTION_TOGGLE_ID}
    icon={mdiRunFast}
    shape="round"
    color={on ? 'primary' : 'secondary'}
    variant={on ? 'filled' : 'ghost'}
    class={on ? '' : 'bg-subtle'}
    aria-label={$t('gopro_action_mode')}
    aria-pressed={on}
    title={on ? $t('gopro_action_mode_off') : $t('gopro_action_mode_on')}
    onclick={() => goproManager.toggleActionMode()}
  />
</span>

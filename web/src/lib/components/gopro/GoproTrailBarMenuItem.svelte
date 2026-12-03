<script lang="ts">
  import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
  import 'media-chrome/menu/media-settings-menu-item';
  import { t } from 'svelte-i18n';

  // "Trails on the progress bar" in the player's settings menu (gopro/PART3.md, step 4.5). media-chrome checks
  // and unchecks the item itself, by mouse and by keyboard, so the new state is read back from it.

  let item = $state<HTMLElement>();

  $effect(() => {
    const element = item;
    if (!element) {
      return;
    }
    const observer = new MutationObserver(() => {
      const checked = element.getAttribute('aria-checked') === 'true';
      if (checked !== goproManager.trailBar) {
        goproManager.trailBar = checked;
      }
    });
    observer.observe(element, { attributes: true, attributeFilter: ['aria-checked'] });
    return () => observer.disconnect();
  });
</script>

<media-settings-menu-item
  bind:this={item}
  type="checkbox"
  aria-checked={goproManager.trailBar ? 'true' : 'false'}
  class="mx-1 rounded-lg p-1 ps-2"
  data-gopro-trail-bar-toggle
>
  {$t('gopro_trail_bar')}
  <!-- no chevron: this item has no submenu -->
  <span slot="suffix"></span>
</media-settings-menu-item>

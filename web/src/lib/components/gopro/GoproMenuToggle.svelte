<script lang="ts">
  import 'media-chrome/menu/media-settings-menu-item';

  // A checkbox in the player's settings menu (gopro/PART3.md, steps 4.5 and 4.6). media-chrome checks and
  // unchecks the item itself, by mouse and by keyboard, so the new state is read back from it.

  interface Props {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    // for tests and the dev tools: data-gopro-toggle
    name: string;
  }

  let { label, checked, onChange, name }: Props = $props();

  let item = $state<HTMLElement>();

  $effect(() => {
    const element = item;
    if (!element) {
      return;
    }
    const observer = new MutationObserver(() => {
      const value = element.getAttribute('aria-checked') === 'true';
      if (value !== checked) {
        onChange(value);
      }
    });
    observer.observe(element, { attributes: true, attributeFilter: ['aria-checked'] });
    return () => observer.disconnect();
  });
</script>

<media-settings-menu-item
  bind:this={item}
  type="checkbox"
  aria-checked={checked ? 'true' : 'false'}
  class="mx-1 rounded-lg p-1 ps-2"
  data-gopro-toggle={name}
>
  {label}
  <!-- no chevron: this item has no submenu -->
  <span slot="suffix"></span>
</media-settings-menu-item>

<script lang="ts">
  // The design's own drawing for air: a rider in the air over the arc of the jump. mdi has none.

  interface Props {
    /** The size and the colour, e.g. `size-4 text-success`. */
    class?: string;
  }

  let { class: className = '' }: Props = $props();
</script>

<svg class="shrink-0 {className}" viewBox="0 0 24 24" aria-hidden="true" data-gopro-air-icon>
  <path
    d="M2.5,20C5.5,9.5 18.5,9.5 21.5,20"
    fill="none"
    stroke="currentColor"
    stroke-width="2.4"
    stroke-linecap="round"
  />
  <circle cx="12" cy="7" r="3" fill="currentColor" />
</svg>

<script lang="ts">
  // A slider of the GoPro search filter (gopro/PART3.md, step 5): its name and its value above it. It is dim while
  // its condition is not selected; the value is in the primary colour while it is, as in the design.

  interface Props {
    name: string;
    label: string;
    /** e.g. 「0.5 秒」 or 「不限」 */
    valueText: string;
    min: number;
    max: number;
    step: number;
    value: number;
    selected: boolean;
    /** Called while it is dragged. */
    oninput?: () => void;
  }

  let { name, label, valueText, min, max, step, value = $bindable(), selected, oninput }: Props = $props();
</script>

<label class="flex flex-col gap-1.5" data-gopro-slider={name} data-selected={selected ? '' : undefined}>
  <!-- The value keeps its room, so a long name wraps the same way whatever the value is. -->
  <span class="flex items-baseline justify-between gap-2 text-sm">
    <span class="min-w-0">{label}</span>
    <span
      class={['min-w-[8ch] shrink-0 text-end whitespace-nowrap tabular-nums', selected && 'font-medium text-primary']}
    >
      {valueText}
    </span>
  </span>
  <input
    type="range"
    class={['w-full accent-primary transition-opacity', !selected && 'opacity-50']}
    {min}
    {max}
    {step}
    bind:value
    aria-valuetext={valueText}
    {oninput}
  />
</label>

<script lang="ts">
  import type { InfoGroup } from '#lib/utils/gopro-basic-info.ts';

  interface Props {
    groups: InfoGroup[];
  }

  let { groups }: Props = $props();
</script>

<div class="flex flex-col gap-3 px-4 pb-4">
  {#each groups as group (group.title)}
    <div class="rounded-2xl border border-light-200 bg-light-100 px-4 py-3">
      <p class="mb-2 text-sm font-medium text-primary">{group.title}</p>
      <dl class="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        {#each group.rows as row (row.label)}
          {#if row.wide}
            <dt class="col-span-2 text-muted">{row.label}</dt>
            <dd class="col-span-2 -mt-1 font-mono text-xs/5 wrap-anywhere">{row.value}</dd>
          {:else}
            <dt class="text-muted">{row.label}</dt>
            <dd class="wrap-anywhere tabular-nums">{row.value}</dd>
          {/if}
        {/each}
      </dl>
    </div>
  {/each}
</div>

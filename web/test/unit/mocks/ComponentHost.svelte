<script lang="ts">
  import { TooltipProvider } from '@immich/ui';
  import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
  import type { Component } from 'svelte';

  // Renders a single component with the providers that the app layout normally supplies.
  // Not generic: Svelte erases the type parameter outside .svelte files, so props are typed loosely, as in PageHost.

  type Props = {
    content: Component<never>;
    contentProps: Record<string, unknown>;
    client: QueryClient;
  };

  let { content, contentProps, client }: Props = $props();

  const Content = $derived(content as Component<Record<string, unknown>>);
</script>

<QueryClientProvider {client}>
  <TooltipProvider>
    <Content {...contentProps} />
  </TooltipProvider>
</QueryClientProvider>

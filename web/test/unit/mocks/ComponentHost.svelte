<script lang="ts" generics="TProps extends Record<string, unknown>">
  import { TooltipProvider } from '@immich/ui';
  import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
  import type { Component } from 'svelte';

  // Renders a single component with the providers that the app layout normally supplies.

  type Props = {
    content: Component<TProps>;
    contentProps: TProps;
    client: QueryClient;
  };

  let { content: Content, contentProps, client }: Props = $props();
</script>

<QueryClientProvider {client}>
  <TooltipProvider>
    <Content {...contentProps} />
  </TooltipProvider>
</QueryClientProvider>

<script lang="ts">
  import { Icon } from '@immich/ui';
  import { mdiInformationOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';
</script>

<div
  role="status"
  class="mx-4 mt-2 mb-1 flex items-center gap-3 rounded-2xl border border-primary-200 bg-primary-50 p-4 text-primary-900"
>
  <Icon icon={mdiInformationOutline} size="24" class="shrink-0 text-primary" />
  <p class="min-w-0">{$t('gopro_unsupported')}</p>
</div>

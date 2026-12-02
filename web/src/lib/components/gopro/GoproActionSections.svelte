<script lang="ts">
  import GoproSection from '#lib/components/gopro/GoproSection.svelte';
  import { HILIGHT_COLOR, getEventCounts, getTrackSummary } from '#lib/utils/gopro.ts';
  import type { GoproDataDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiBookmark, mdiCamera, mdiFlash, mdiMapMarkerPath, mdiPulse } from '@mdi/js';
  import { t } from 'svelte-i18n';

  interface Props {
    data: GoproDataDto;
  }

  let { data }: Props = $props();

  const counts = $derived(getEventCounts(data));

  const sensorSummary = $derived.by(() => {
    if (!data.series) {
      return $t('gopro_no_sensor_data');
    }
    if (data.timeLapse) {
      return $t('gopro_time_lapse');
    }
    return $t('gopro_sensor_summary', { values: counts });
  });
</script>

<div
  class="mx-4 mt-5 mb-2 flex items-center gap-2 rounded-xl border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-primary-900"
>
  <Icon icon={mdiFlash} size="18" class="shrink-0 text-primary" />
  <span class="shrink-0 font-medium">{$t('gopro_action_mode')}</span>
  <span class="min-w-0 text-xs text-muted">{$t('gopro_action_mode_sticky')}</span>
</div>

<GoproSection key="basic" icon={mdiCamera} title={$t('gopro_section_basic')} summary={data.camera.model ?? undefined} />

<GoproSection
  key="track"
  icon={mdiMapMarkerPath}
  title={$t('gopro_section_track')}
  summary={getTrackSummary(data) ?? $t('gopro_no_gps_track')}
/>

<GoproSection
  key="hilight"
  icon={mdiBookmark}
  iconColor={HILIGHT_COLOR}
  title={$t('gopro_section_hilight')}
  summary={$t('gopro_hilight_count', { values: { count: data.hilights.length } })}
/>

<GoproSection key="sensor" icon={mdiPulse} title={$t('gopro_section_sensor')} summary={sensorSummary} />

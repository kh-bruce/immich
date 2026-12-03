<script lang="ts">
  import GoproBasicInfo from '#lib/components/gopro/GoproBasicInfo.svelte';
  import GoproHilightList from '#lib/components/gopro/GoproHilightList.svelte';
  import GoproSection from '#lib/components/gopro/GoproSection.svelte';
  import GoproSensorSection from '#lib/components/gopro/GoproSensorSection.svelte';
  import GoproTrackSection from '#lib/components/gopro/GoproTrackSection.svelte';
  import { getBasicInfo, getBasicSummary } from '#lib/utils/gopro-basic-info.ts';
  import { HILIGHT_COLOR, getEventCounts, getTrackSummary } from '#lib/utils/gopro.ts';
  import type { AssetResponseDto, GoproDataDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiBookmark, mdiCamera, mdiFlash, mdiMapMarkerPath, mdiPulse } from '@mdi/js';
  import { t } from 'svelte-i18n';

  interface Props {
    asset: AssetResponseDto;
    data: GoproDataDto;
  }

  let { asset, data }: Props = $props();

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

<GoproSection key="basic" icon={mdiCamera} title={$t('gopro_section_basic')} summary={getBasicSummary($t, data, asset)}>
  <GoproBasicInfo groups={getBasicInfo($t, data, asset)} />
</GoproSection>

{#if data.track && data.gps}
  <GoproSection key="track" icon={mdiMapMarkerPath} title={$t('gopro_section_track')} summary={getTrackSummary(data)}>
    <GoproTrackSection assetId={asset.id} track={data.track} gps={data.gps} trails={data.trails} />
  </GoproSection>
{:else}
  <GoproSection
    key="track"
    icon={mdiMapMarkerPath}
    title={$t('gopro_section_track')}
    summary={$t('gopro_no_gps_track')}
  />
{/if}

<GoproSection
  key="hilight"
  icon={mdiBookmark}
  iconColor={HILIGHT_COLOR}
  title={$t('gopro_section_hilight')}
  summary={$t('gopro_hilight_count', { values: { count: data.hilights.length } })}
>
  <GoproHilightList assetId={asset.id} {data} />
</GoproSection>

<!-- Time-lapse videos have no live readings: a second of video is more than a second of riding. -->
{#if data.series && !data.timeLapse}
  <GoproSection key="sensor" icon={mdiPulse} title={$t('gopro_section_sensor')} summary={sensorSummary}>
    <GoproSensorSection assetId={asset.id} {data} series={data.series} />
  </GoproSection>
{:else}
  <GoproSection key="sensor" icon={mdiPulse} title={$t('gopro_section_sensor')} summary={sensorSummary} />
{/if}

<script lang="ts">
  import GoproBasicInfo from '#lib/components/gopro/GoproBasicInfo.svelte';
  import GoproHilightList from '#lib/components/gopro/GoproHilightList.svelte';
  import GoproSection from '#lib/components/gopro/GoproSection.svelte';
  import GoproSensorSection from '#lib/components/gopro/GoproSensorSection.svelte';
  import GoproTrackSection from '#lib/components/gopro/GoproTrackSection.svelte';
  import { getBasicInfo, getBasicSummary } from '#lib/utils/gopro-basic-info.ts';
  import { HILIGHT_COLOR, getEventCounts, getTrackSummary } from '#lib/utils/gopro.ts';
  import type { AssetResponseDto, GoproDataDto } from '@immich/sdk';
  import { mdiBookmark, mdiCamera, mdiMapMarkerPath, mdiPulse } from '@mdi/js';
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

<GoproSection key="basic" icon={mdiCamera} title={$t('gopro_section_basic')} summary={getBasicSummary($t, data, asset)}>
  <GoproBasicInfo groups={getBasicInfo($t, data, asset)} />
</GoproSection>

<!-- HiLight sits above the track (user, 2026-12-04). -->
<GoproSection
  key="hilight"
  icon={mdiBookmark}
  iconColor={HILIGHT_COLOR}
  title={$t('gopro_section_hilight')}
  summary={$t('gopro_hilight_count', { values: { count: data.hilights.length } })}
>
  <GoproHilightList assetId={asset.id} {data} />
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

<!-- Time-lapse videos have no live readings: a second of video is more than a second of riding. -->
{#if data.series && !data.timeLapse}
  <GoproSection key="sensor" icon={mdiPulse} title={$t('gopro_section_sensor')} summary={sensorSummary}>
    <GoproSensorSection assetId={asset.id} {data} series={data.series} />
  </GoproSection>
{:else}
  <GoproSection key="sensor" icon={mdiPulse} title={$t('gopro_section_sensor')} summary={sensorSummary} />
{/if}

import { getSegmentIndexAt, getTrailLabel, getTrailStyle, isNamedSegment } from '#lib/utils/gopro-trails.ts';
import { GoproTrailConfidence, type GoproTrailSegmentDto } from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

// The tiles on the video (gopro/PART3.md, step 4.6): the current trail, the speed and the altitude, stacked
// in the top left corner of the viewer, outside the picture when the video is narrower than the viewer.

/** Space between the viewer's left edge and the tiles, as in the design. */
export const TILE_MARGIN = 16;

// the viewer's top bar (AssetViewer's first grid row)
const TOP_BAR_HEIGHT = 64;

/** The top of the first tile: under the top bar, clear of its close button. */
export const TILES_TOP = TOP_BAR_HEIGHT + 8;

/**
The trail tile at a moment: the sign and name of the trail ("Filthy Ape?" when unsure, drawn dashed like the
design), or a gray dash on unnamed ways and off the trails, so the tiles under it do not move.
*/
export const getTrailTile = ($t: MessageFormatter, segments: GoproTrailSegmentDto[], seconds: number) => {
  const segment = segments[getSegmentIndexAt(segments, seconds)];
  if (!segment || !isNamedSegment(segment)) {
    return { style: 'gap' as const, label: undefined, unsure: false };
  }
  return {
    style: getTrailStyle(segment.kind, segment.difficulty),
    label: getTrailLabel($t, segment),
    unsure: segment.confidence === GoproTrailConfidence.Low,
  };
};

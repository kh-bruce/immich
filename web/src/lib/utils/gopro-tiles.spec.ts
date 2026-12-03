import { getTrailTile } from '#lib/utils/gopro-tiles.ts';
import { goproTrails } from '#test/unit/gopro-data.ts';
import { GoproTrailSegmentKind } from '@immich/sdk';
import type { MessageFormatter } from 'svelte-i18n';

const $t = ((key: string, options?: { values?: Record<string, unknown> }) =>
  key === 'gopro_trail_unsure' ? `${String(options?.values?.name)}?` : key) as MessageFormatter;

describe('getTrailTile', () => {
  it('shows the sign and the name of the trail playing now, with a question mark when unsure', () => {
    expect(getTrailTile($t, goproTrails(), 10)).toEqual({ style: 'black', label: 'Lower A-Line', unsure: false });
    expect(getTrailTile($t, goproTrails(), 40)).toEqual({ style: 'blue', label: 'Naughty Hands?', unsure: true });
    // a likely match has no question mark, like the map label
    expect(getTrailTile($t, goproTrails(), 70)).toEqual({ style: 'green', label: 'Lower Ez Does It', unsure: false });
  });

  it('shows only a gray sign on unnamed ways and off the trails', () => {
    const segments = goproTrails();
    segments[1] = { ...segments[1], name: null, difficulty: null };
    segments[2] = { ...segments[2], kind: GoproTrailSegmentKind.Off };

    expect(getTrailTile($t, segments, 10)).toEqual({ style: 'gap', label: undefined, unsure: false });
    expect(getTrailTile($t, segments, 40)).toEqual({ style: 'gap', label: undefined, unsure: false });
    expect(getTrailTile($t, [], 40)).toEqual({ style: 'gap', label: undefined, unsure: false });
  });
});

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { TrailNetwork, TrailSnapshot } from 'src/utils/gopro/trails.js';

// The trail snapshot that ships with the server. It is frozen: the same video must always get the same trails.
// Built by gopro/tools/build_trail_snapshot.py from OpenStreetMap as it was on 2025-09-01 (Whistler only).
const SNAPSHOT_FILE = join(dirname(import.meta.filename), 'data', 'whistler-trails-2025-09-01.json.gz');

export const readTrailSnapshot = (file = SNAPSHOT_FILE): TrailSnapshot =>
  JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));

let loaded: { snapshot: TrailSnapshot; network: TrailNetwork } | undefined;

/** The snapshot and its index. Read on first use (about 1.5 MB of JSON) and kept in memory. */
export const getTrailData = () => {
  if (!loaded) {
    const snapshot = readTrailSnapshot();
    loaded = { snapshot, network: new TrailNetwork(snapshot.ways) };
  }
  return loaded;
};

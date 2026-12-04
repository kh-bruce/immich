import { browser } from '$app/env';

export type GoproSectionKey = 'basic' | 'track' | 'hilight' | 'sensor';

/** The tiles on the video (gopro/PART3.md, step 4.6), top to bottom. */
export type GoproTileKey = 'trail' | 'speed' | 'altitude';

export const GOPRO_TILE_KEYS: GoproTileKey[] = ['trail', 'speed', 'altitude'];

type Tiles = Record<GoproTileKey, boolean>;

type Sections = Record<GoproSectionKey, boolean>;

const ACTION_MODE_KEY = 'gopro-action-mode';
const SECTIONS_KEY = 'gopro-sections';
const TRAIL_BAR_KEY = 'gopro-trail-bar';
const TILES_KEY = 'gopro-tiles';

// Only HiLight starts open (user, 2026-12-04).
const defaultSections = (): Sections => ({ basic: false, track: false, hilight: true, sensor: false });
// Off until turned on in the player's settings menu (user, 2026-12-04).
const defaultTiles = (): Tiles => ({ trail: false, speed: false, altitude: false });

// Action mode and the collapsed sections only last for the browser session (gopro/SPEC.md, section 3).
const read = (key: string): unknown => {
  if (!browser) {
    return;
  }
  try {
    const text = sessionStorage.getItem(key);
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return;
  }
};

const write = (key: string, value: unknown) => {
  if (browser) {
    sessionStorage.setItem(key, JSON.stringify(value));
  }
};

// The trail bar is a viewing preference, kept like Immich's video preferences (loop, autoplay) in the browser.
const readTrailBar = () => {
  if (!browser) {
    return true;
  }
  return localStorage.getItem(TRAIL_BAR_KEY) !== 'false';
};

// The tiles on the video are viewing preferences too; each one is off until it is turned on.
const readTiles = (): Tiles => {
  const tiles = defaultTiles();
  if (!browser) {
    return tiles;
  }
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TILES_KEY) ?? 'null');
    for (const key of GOPRO_TILE_KEYS) {
      const value = (stored as Record<string, unknown> | null)?.[key];
      if (typeof value === 'boolean') {
        tiles[key] = value;
      }
    }
  } catch {
    // a broken value means the defaults
  }
  return tiles;
};

const readSections = (): Sections => {
  const sections = defaultSections();
  const stored = read(SECTIONS_KEY);
  if (stored && typeof stored === 'object') {
    for (const key of Object.keys(sections) as GoproSectionKey[]) {
      const value = (stored as Record<string, unknown>)[key];
      if (typeof value === 'boolean') {
        sections[key] = value;
      }
    }
  }
  return sections;
};

/** The parts of the video element (or hls-video) that the panel needs. */
export type GoproPlayer = Pick<
  HTMLMediaElement,
  'currentTime' | 'duration' | 'paused' | 'addEventListener' | 'removeEventListener'
>;

// While a video plays, the panel follows it about 15 times a second; `timeupdate` alone is only ~4 Hz.
const FOLLOW_INTERVAL_MS = 66;

/** How long the pointer has to rest before the viewer's buttons and bars fade out in trail mode. */
export const IMMERSIVE_IDLE_MS = 3000;

/** Elements that keep the viewer's buttons and bars shown while the pointer is on them. */
export const KEEP_UI_SELECTOR = '[data-gopro-keep-ui]';

class GoproManager {
  #actionMode = $state(read(ACTION_MODE_KEY) === true);
  #sections = $state(readSections());
  #focusToggle = false;

  #player: GoproPlayer | undefined;
  #playerAssetId = $state<string>();
  #currentTime = $state(0);

  #trailBar = $state(readTrailBar());
  #tiles = $state(readTiles());
  #uiHidden = $state(false);

  /**
  The video viewer calls this for the video it shows; the returned function detaches it again.
  Only one player is followed at a time, the one attached last.
  */
  attachPlayer(player: GoproPlayer, assetId: string) {
    this.#player = player;
    this.#playerAssetId = assetId;
    this.#currentTime = player.currentTime || 0;

    let frame = 0;
    let last = 0;
    const update = () => {
      this.#currentTime = player.currentTime || 0;
    };
    const follow = (now: number) => {
      if (now - last >= FOLLOW_INTERVAL_MS) {
        last = now;
        update();
      }
      frame = requestAnimationFrame(follow);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      update();
    };

    const events: Array<[string, () => void]> = [
      ['timeupdate', update],
      ['seeked', update],
      ['playing', start],
      ['pause', stop],
      ['ended', stop],
    ];
    for (const [event, handler] of events) {
      player.addEventListener(event, handler);
    }
    if (!player.paused) {
      start();
    }

    return () => {
      cancelAnimationFrame(frame);
      for (const [event, handler] of events) {
        player.removeEventListener(event, handler);
      }
      if (this.#player === player) {
        this.#player = undefined;
        this.#playerAssetId = undefined;
        this.#currentTime = 0;
      }
    };
  }

  /** Playback position in seconds of the given asset, or undefined when that asset is not the one playing. */
  getTime(assetId: string) {
    return this.#playerAssetId === assetId ? this.#currentTime : undefined;
  }

  /** Jump the player to a moment, if it shows the given asset. */
  seek(assetId: string, seconds: number) {
    const player = this.#player;
    if (!player || this.#playerAssetId !== assetId) {
      return;
    }
    const end = Number.isFinite(player.duration) ? player.duration : Infinity;
    player.currentTime = Math.min(Math.max(0, seconds), end);
    this.#currentTime = player.currentTime;
  }

  /** Whether the progress bar shows the trails of a GoPro video (the player's settings menu). */
  get trailBar() {
    return this.#trailBar;
  }

  set trailBar(value: boolean) {
    this.#trailBar = value;
    if (browser) {
      localStorage.setItem(TRAIL_BAR_KEY, String(value));
    }
  }

  /** Which tiles the video shows in its top left corner (the player's settings menu). */
  get tiles(): Readonly<Tiles> {
    return this.#tiles;
  }

  setTile(key: GoproTileKey, value: boolean) {
    this.#tiles[key] = value;
    if (browser) {
      localStorage.setItem(TILES_KEY, JSON.stringify(this.#tiles));
    }
  }

  /** True while the viewer's buttons and bars are faded out (see `startImmersive`). */
  get uiHidden() {
    return this.#uiHidden;
  }

  /**
  Trail mode of the player (gopro/PART3.md, step 4.5): while the video plays and nothing moves for a few
  seconds, the viewer's buttons and bars fade out. Moving the pointer, touching or a key brings them back;
  they stay while the pointer rests on them. Returns the function that stops it.
  */
  startImmersive(player: GoproPlayer) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onUi = false;

    const show = () => {
      clearTimeout(timer);
      this.#uiHidden = false;
      if (!player.paused && !onUi) {
        timer = setTimeout(() => (this.#uiHidden = true), IMMERSIVE_IDLE_MS);
      }
    };
    const onActivity = (event: Event) => {
      if (event.type === 'pointermove' || event.type === 'pointerdown') {
        onUi = event.target instanceof Element && event.target.closest(KEEP_UI_SELECTOR) !== null;
      }
      show();
    };
    const onLeave = () => {
      onUi = false;
      show();
    };

    const windowEvents = ['pointermove', 'pointerdown', 'keydown', 'wheel'];
    const playerEvents = ['play', 'playing', 'pause', 'ended'];
    for (const event of windowEvents) {
      addEventListener(event, onActivity, { capture: true, passive: true });
    }
    document.documentElement.addEventListener('pointerleave', onLeave);
    for (const event of playerEvents) {
      player.addEventListener(event, show);
    }
    show();

    return () => {
      clearTimeout(timer);
      for (const event of windowEvents) {
        removeEventListener(event, onActivity, { capture: true });
      }
      document.documentElement.removeEventListener('pointerleave', onLeave);
      for (const event of playerEvents) {
        player.removeEventListener(event, show);
      }
      this.#uiHidden = false;
    };
  }

  get actionMode() {
    return this.#actionMode;
  }

  set actionMode(value: boolean) {
    this.#actionMode = value;
    write(ACTION_MODE_KEY, value);
  }

  /** The detail panel swaps its header when the mode changes, so the new toggle takes the focus back. */
  toggleActionMode({ keepFocus = false } = {}) {
    this.#focusToggle = keepFocus;
    this.actionMode = !this.actionMode;
  }

  takeToggleFocus() {
    const focus = this.#focusToggle;
    this.#focusToggle = false;
    return focus;
  }

  isOpen(key: GoproSectionKey) {
    return this.#sections[key];
  }

  toggleSection(key: GoproSectionKey) {
    this.#sections[key] = !this.#sections[key];
    write(SECTIONS_KEY, this.#sections);
  }

  reset() {
    if (browser) {
      sessionStorage.removeItem(ACTION_MODE_KEY);
      sessionStorage.removeItem(SECTIONS_KEY);
      localStorage.removeItem(TRAIL_BAR_KEY);
      localStorage.removeItem(TILES_KEY);
    }
    this.#actionMode = false;
    this.#sections = defaultSections();
    this.#focusToggle = false;
    this.#player = undefined;
    this.#playerAssetId = undefined;
    this.#currentTime = 0;
    this.#trailBar = true;
    this.#tiles = defaultTiles();
    this.#uiHidden = false;
  }
}

export const goproManager = new GoproManager();

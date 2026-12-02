import { browser } from '$app/env';

export type GoproSectionKey = 'basic' | 'track' | 'hilight' | 'sensor';

type Sections = Record<GoproSectionKey, boolean>;

const ACTION_MODE_KEY = 'gopro-action-mode';
const SECTIONS_KEY = 'gopro-sections';

const defaultSections = (): Sections => ({ basic: false, track: true, hilight: true, sensor: true });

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

class GoproManager {
  #actionMode = $state(read(ACTION_MODE_KEY) === true);
  #sections = $state(readSections());
  #focusToggle = false;

  #player: GoproPlayer | undefined;
  #playerAssetId = $state<string>();
  #currentTime = $state(0);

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
    }
    this.#actionMode = false;
    this.#sections = defaultSections();
    this.#focusToggle = false;
    this.#player = undefined;
    this.#playerAssetId = undefined;
    this.#currentTime = 0;
  }
}

export const goproManager = new GoproManager();

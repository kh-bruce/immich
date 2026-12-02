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

class GoproManager {
  #actionMode = $state(read(ACTION_MODE_KEY) === true);
  #sections = $state(readSections());
  #focusToggle = false;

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
  }
}

export const goproManager = new GoproManager();

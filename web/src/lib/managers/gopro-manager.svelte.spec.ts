import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';

describe('goproManager', () => {
  beforeEach(() => goproManager.reset());
  afterAll(() => goproManager.reset());

  it('starts with Action mode off, basic info collapsed and the other sections open', () => {
    expect(goproManager.actionMode).toBe(false);
    expect(goproManager.isOpen('basic')).toBe(false);
    expect(goproManager.isOpen('track')).toBe(true);
    expect(goproManager.isOpen('hilight')).toBe(true);
    expect(goproManager.isOpen('sensor')).toBe(true);
  });

  it('keeps Action mode and the sections in session storage only', () => {
    goproManager.toggleActionMode();
    goproManager.toggleSection('basic');
    goproManager.toggleSection('sensor');

    expect(goproManager.actionMode).toBe(true);
    expect(JSON.parse(sessionStorage.getItem('gopro-action-mode')!)).toBe(true);
    expect(JSON.parse(sessionStorage.getItem('gopro-sections')!)).toEqual({
      basic: true,
      track: true,
      hilight: true,
      sensor: false,
    });
    expect(localStorage.getItem('gopro-action-mode')).toBeNull();
    expect(localStorage.getItem('gopro-sections')).toBeNull();
  });

  it('hands the focus to the new toggle once', () => {
    goproManager.toggleActionMode({ keepFocus: true });
    expect(goproManager.takeToggleFocus()).toBe(true);
    expect(goproManager.takeToggleFocus()).toBe(false);

    goproManager.toggleActionMode();
    expect(goproManager.takeToggleFocus()).toBe(false);
  });
});

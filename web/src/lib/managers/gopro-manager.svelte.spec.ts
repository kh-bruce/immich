import { IMMERSIVE_IDLE_MS, goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { FakePlayer } from '#test/unit/gopro-data.ts';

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

  describe('player', () => {
    it('follows the playback position of the attached video only', () => {
      const player = new FakePlayer();
      goproManager.attachPlayer(player, 'video-1');

      player.playTo(12.5);
      expect(goproManager.getTime('video-1')).toBe(12.5);
      expect(goproManager.getTime('video-2')).toBeUndefined();
    });

    it('seeks within the video, and ignores other assets', () => {
      const player = new FakePlayer();
      goproManager.attachPlayer(player, 'video-1');

      goproManager.seek('video-1', 33.9);
      expect(player.currentTime).toBe(33.9);
      expect(goproManager.getTime('video-1')).toBe(33.9);

      goproManager.seek('video-1', -3);
      expect(player.currentTime).toBe(0);
      goproManager.seek('video-1', 500);
      expect(player.currentTime).toBe(102.2);

      goproManager.seek('video-2', 10);
      expect(player.currentTime).toBe(102.2);
    });

    it('stops following when detached, but not when an older player detaches late', () => {
      const first = new FakePlayer();
      const detachFirst = goproManager.attachPlayer(first, 'video-1');
      const second = new FakePlayer();
      const detachSecond = goproManager.attachPlayer(second, 'video-2');

      detachFirst();
      second.playTo(4);
      expect(goproManager.getTime('video-2')).toBe(4);

      first.playTo(9);
      expect(goproManager.getTime('video-1')).toBeUndefined();

      detachSecond();
      expect(goproManager.getTime('video-2')).toBeUndefined();
      goproManager.seek('video-2', 10);
      expect(second.currentTime).toBe(4);
    });
  });

  it('shows the trails on the progress bar until turned off, and keeps that in the browser', () => {
    expect(goproManager.trailBar).toBe(true);

    goproManager.trailBar = false;
    expect(localStorage.getItem('gopro-trail-bar')).toBe('false');
    goproManager.trailBar = true;
    expect(localStorage.getItem('gopro-trail-bar')).toBe('true');
  });

  it('shows every tile on the video until it is turned off, and keeps that in the browser', () => {
    expect(goproManager.tiles).toEqual({ trail: true, speed: true, altitude: true });

    goproManager.setTile('speed', false);
    expect(goproManager.tiles).toEqual({ trail: true, speed: false, altitude: true });
    expect(JSON.parse(localStorage.getItem('gopro-tiles')!)).toEqual({ trail: true, speed: false, altitude: true });

    goproManager.reset();
    expect(localStorage.getItem('gopro-tiles')).toBeNull();
    expect(goproManager.tiles.speed).toBe(true);
  });

  describe('fading the viewer out in trail mode', () => {
    let player: FakePlayer;
    let stop: () => void;

    const play = () => {
      player.paused = false;
      player.dispatchEvent(new Event('play'));
    };
    const move = (target: EventTarget = document.body) =>
      target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));

    beforeEach(() => {
      vi.useFakeTimers();
      player = new FakePlayer();
      stop = goproManager.startImmersive(player);
    });
    afterEach(() => {
      stop();
      vi.useRealTimers();
    });

    it('fades out a few seconds after the pointer stops while the video plays', () => {
      play();
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS - 1);
      expect(goproManager.uiHidden).toBe(false);
      vi.advanceTimersByTime(1);
      expect(goproManager.uiHidden).toBe(true);

      move();
      expect(goproManager.uiHidden).toBe(false);
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS);
      expect(goproManager.uiHidden).toBe(true);

      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
      expect(goproManager.uiHidden).toBe(false);
    });

    it('stays while paused', () => {
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS * 2);
      expect(goproManager.uiHidden).toBe(false);

      play();
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS);
      expect(goproManager.uiHidden).toBe(true);

      player.paused = true;
      player.dispatchEvent(new Event('pause'));
      expect(goproManager.uiHidden).toBe(false);
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS * 2);
      expect(goproManager.uiHidden).toBe(false);
    });

    it('stays while the pointer rests on the bars and buttons', () => {
      const bar = document.createElement('div');
      bar.dataset.goproKeepUi = '';
      const button = document.createElement('button');
      bar.append(button);
      document.body.append(bar);

      play();
      move(button);
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS * 2);
      expect(goproManager.uiHidden).toBe(false);

      move();
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS);
      expect(goproManager.uiHidden).toBe(true);
      bar.remove();
    });

    it('shows everything again when it stops', () => {
      play();
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS);
      expect(goproManager.uiHidden).toBe(true);

      stop();
      expect(goproManager.uiHidden).toBe(false);
      play();
      vi.advanceTimersByTime(IMMERSIVE_IDLE_MS * 2);
      expect(goproManager.uiHidden).toBe(false);
    });
  });
});

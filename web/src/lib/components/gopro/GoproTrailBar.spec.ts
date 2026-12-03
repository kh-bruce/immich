import GoproTrailBarMenuItem from '#lib/components/gopro/GoproTrailBarMenuItem.svelte';
import GoproTrailTimeRange from '#lib/components/gopro/GoproTrailTimeRange.svelte';
import { goproManager } from '#lib/managers/gopro-manager.svelte.ts';
import { goproTrails } from '#test/unit/gopro-data.ts';
import 'media-chrome/menu/media-settings-menu';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';

type TimeRange = HTMLElement & { range: HTMLInputElement; updateBar: () => void };

const DURATION = 102.2;

const show = async () => {
  await render(GoproTrailTimeRange, { segments: goproTrails(), duration: DURATION });
  return { range: document.querySelector<TimeRange>('immich-time-range')! };
};

// media-chrome puts the time under the pointer on the range while the pointer is over it.
const hoverAt = async (range: TimeRange, seconds: number) => {
  range.dispatchEvent(new PointerEvent('pointerenter'));
  range.setAttribute('mediapreviewtime', String(seconds));
  await expect.poll(() => range.getAttribute('mediapreviewtime')).toBe(String(seconds));
};

const pieces = () => [...document.querySelectorAll<HTMLElement>('[data-gopro-trail-piece]')];
const playedWidth = (piece: HTMLElement) =>
  Number(piece.querySelector<HTMLElement>('[data-gopro-trail-played]')!.style.width.replace('%', ''));

describe('GoproTrailTimeRange', () => {
  it('colours the progress bar by trail', async () => {
    await show();

    expect(pieces().map((piece) => piece.dataset.goproTrailPiece)).toEqual([
      'unknown',
      'blue',
      'black',
      'blue',
      'black',
      'green',
      'black',
    ]);
  });

  it('draws the bar where the time range has its track, 10 px thick', async () => {
    const { range } = await show();

    const track = range.shadowRoot!.querySelector('#track')!.getBoundingClientRect();
    const bar = document.querySelector('[data-gopro-trail-bar-track]')!.getBoundingClientRect();
    expect(track.height).toBe(10);
    expect(bar.left).toBeCloseTo(track.left, 1);
    expect(bar.width).toBeCloseTo(track.width, 1);
    expect(bar.top).toBeCloseTo(track.top, 1);
    expect(bar.height).toBeCloseTo(track.height, 1);
  });

  it('lights up the bar up to the thumb, also while dragging', async () => {
    const { range } = await show();
    expect(pieces().map((piece) => playedWidth(piece))).toEqual([0, 0, 0, 0, 0, 0, 0]);

    // the thumb at 51.1 s, inside Naughty Hands (0:29.85–0:59.16)
    range.range.valueAsNumber = 0.5;
    range.updateBar();

    await expect.poll(() => playedWidth(pieces()[3])).toBeCloseTo(((51.1 - 29.85) / (59.16 - 29.85)) * 100, 1);
    expect(pieces().map((piece) => playedWidth(piece) > 0)).toEqual([true, true, true, true, false, false, false]);
    expect(playedWidth(pieces()[2])).toBe(100);
  });

  it('shows the trail under the pointer above the time, with how sure the match is', async () => {
    const { range } = await show();

    await hoverAt(range, 40);
    const preview = page
      .getByText(/gopro_trail_unsure/)
      .element()
      .closest('[data-gopro-trail-preview]')!;
    expect(preview.textContent?.replaceAll(/\s+/g, ' ').trim()).toBe(
      'gopro_trail_unsure · gopro_trail_confidence_low gopro_trail_alternatives · 0:29–0:59',
    );
    expect(preview.getAttribute('slot')).toBe('preview');
    expect(document.querySelector('[data-gopro-trail-hover]')).not.toBeNull();
    // the time stays in the preview, under the trail
    expect(range.querySelector('media-preview-time-display[slot=preview]')).not.toBeNull();

    // a sure match: no label, no other trails
    range.setAttribute('mediapreviewtime', '10');
    await expect
      .poll(() => document.querySelector('[data-gopro-trail-preview]')?.textContent?.replaceAll(/\s+/g, ' ').trim())
      .toBe('Lower A-Line 0:08–0:29');
  });

  it('shows only the time where there are no trails, and nothing once the pointer leaves', async () => {
    const { range } = await show();

    await hoverAt(range, 0.05);
    expect(document.querySelector('[data-gopro-trail-preview]')).toBeNull();
    expect(document.querySelector('[data-gopro-trail-hover]')).toBeNull();

    range.setAttribute('mediapreviewtime', '40');
    await expect.poll(() => document.querySelector('[data-gopro-trail-hover]')).not.toBeNull();
    range.dispatchEvent(new PointerEvent('pointerleave'));
    await expect.poll(() => document.querySelector('[data-gopro-trail-hover]')).toBeNull();
  });
});

describe('GoproTrailBarMenuItem', () => {
  beforeEach(() => goproManager.reset());
  afterAll(() => goproManager.reset());

  it('turns the trail bar off and on from the settings menu', async () => {
    const menu = document.createElement('media-settings-menu');
    document.body.append(menu);
    await render(GoproTrailBarMenuItem, { target: menu });

    const item = page.getByRole('menuitemcheckbox', { name: 'gopro_trail_bar' });
    await expect.element(item).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(item);
    await expect.poll(() => goproManager.trailBar).toBe(false);
    await expect.element(item).toHaveAttribute('aria-checked', 'false');

    await userEvent.click(item);
    await expect.poll(() => goproManager.trailBar).toBe(true);
    menu.remove();
  });

  it('follows the setting', async () => {
    await render(GoproTrailBarMenuItem);
    const item = page.getByRole('menuitemcheckbox', { name: 'gopro_trail_bar' });

    goproManager.trailBar = false;
    await expect.element(item).toHaveAttribute('aria-checked', 'false');
  });
});

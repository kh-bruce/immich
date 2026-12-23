import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { getAssetGoproQuery } from '#lib/queries/gopro.query.ts';

describe('getAssetGoproQuery', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for the GoPro data of an asset, except on a shared link', () => {
    const isSharedLink = vi.spyOn(authManager, 'isSharedLink', 'get').mockReturnValue(false);
    expect(getAssetGoproQuery('asset-1').enabled).toBe(true);

    isSharedLink.mockReturnValue(true);
    expect(getAssetGoproQuery('asset-1').enabled).toBe(false);
  });
});

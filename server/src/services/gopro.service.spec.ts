import { BadRequestException } from '@nestjs/common';
import { GoproService } from 'src/services/gopro.service.js';
import { deriveGopro } from 'src/utils/gopro/derive.js';
import { authStub } from 'test/fixtures/auth.stub.js';
import { factory } from 'test/small.factory.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

const data = deriveGopro({
  duration: 10,
  muid: 'abcd',
  settings: { MINF: 'HERO9 Black' },
  hilights: { hmmt: [3000], hlmt: [] },
  telemetryPayloads: 0,
  gps: [],
  gpsTimes: [],
  accl: [],
  gravity: [],
  audioLevel: [],
  wind: [],
  micWet: [],
});

describe(GoproService.name, () => {
  let sut: GoproService;
  let mocks: ServiceMocks;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(GoproService));
  });

  describe('getForAsset', () => {
    it('should require asset read permission', async () => {
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set());

      await expect(sut.getForAsset(authStub.admin, 'asset-1')).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.gopro.getByAssetId).not.toHaveBeenCalled();
    });

    it('should return the stored GoPro data', async () => {
      const assetId = factory.uuid();
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([assetId]));
      mocks.gopro.getByAssetId.mockResolvedValue({
        assetId,
        hilightCount: 1,
        distance: null,
        descent: null,
        maxSpeed: null,
        data,
        updatedAt: new Date(),
      });

      await expect(sut.getForAsset(authStub.admin, assetId)).resolves.toEqual({ gopro: data });

      expect(mocks.access.asset.checkOwnerAccess).toHaveBeenCalledWith(
        authStub.admin.user.id,
        new Set([assetId]),
        undefined,
      );
      expect(mocks.gopro.getByAssetId).toHaveBeenCalledWith(assetId);
    });

    it('should return null for an asset without GoPro data', async () => {
      const assetId = factory.uuid();
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([assetId]));
      mocks.gopro.getByAssetId.mockResolvedValue(void 0);

      await expect(sut.getForAsset(authStub.admin, assetId)).resolves.toEqual({ gopro: null });
    });
  });
});

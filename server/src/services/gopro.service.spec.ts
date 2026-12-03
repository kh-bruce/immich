import { BadRequestException } from '@nestjs/common';
import { GoproService } from 'src/services/gopro.service.js';
import { GoproData, deriveGopro } from 'src/utils/gopro/derive.js';
import { getTrailData } from 'src/utils/gopro/trail-data.js';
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

const makeRow = (assetId: string, gopro: GoproData) => ({
  assetId,
  hilightCount: 0,
  distance: null,
  descent: null,
  maxSpeed: null,
  data: gopro,
  updatedAt: new Date(),
});

/** A ride down the longest way of Blue Velvet, as it would be stored. */
const blueVelvet = () => {
  const way = getTrailData()
    .snapshot.ways.filter(({ name }) => name === 'Blue Velvet')
    .toSorted((a, b) => b.points.length - a.points.length)[0];
  const track = {
    t: way.points.map((_, index) => index),
    latitude: way.points.map(([latitude]) => latitude),
    longitude: way.points.map(([, longitude]) => longitude),
    altitude: way.points.map(() => 700),
    speed: way.points.map(() => 5),
    distance: way.points.map((_, index) => index * 5),
  };
  return { way, track };
};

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

  describe('getTrails', () => {
    it('should require asset read permission', async () => {
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set());

      await expect(sut.getTrails(authStub.admin, 'asset-1')).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.gopro.getByAssetId).not.toHaveBeenCalled();
    });

    it('should return the trails and lifts around the track', async () => {
      const assetId = factory.uuid();
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([assetId]));
      const { way, track } = blueVelvet();
      mocks.gopro.getByAssetId.mockResolvedValue(makeRow(assetId, { ...data, track, trails: [] }));

      const { map } = await sut.getTrails(authStub.admin, assetId);

      expect(map).toMatchObject({ source: expect.stringContaining('OpenStreetMap'), date: '2025-09-01T00:00:00Z' });
      const ids = map!.ways.map(({ id }) => id);
      expect(ids).toEqual(ids.toSorted((a, b) => a - b));
      expect(map!.ways.find(({ id }) => id === way.id)).toEqual({
        id: way.id,
        kind: 'trail',
        type: way.type,
        name: 'Blue Velvet',
        difficulty: 'blue',
        latitude: way.points.map(([latitude]) => Number(latitude.toFixed(6))),
        longitude: way.points.map(([, longitude]) => Number(longitude.toFixed(6))),
      });
      // only the neighbourhood of the track, not the whole of Whistler
      expect(map!.ways.length).toBeGreaterThan(10);
      expect(map!.ways.length).toBeLessThan(getTrailData().snapshot.ways.length / 2);
      expect(mocks.gopro.getByAssetId).toHaveBeenCalledWith(assetId);
    });

    it('should return null for a video without trails', async () => {
      const assetId = factory.uuid();
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set([assetId]));

      mocks.gopro.getByAssetId.mockResolvedValue(void 0);
      await expect(sut.getTrails(authStub.admin, assetId)).resolves.toEqual({ map: null });

      // no track
      mocks.gopro.getByAssetId.mockResolvedValue(makeRow(assetId, data));
      await expect(sut.getTrails(authStub.admin, assetId)).resolves.toEqual({ map: null });

      // a track outside the area of the trail data
      mocks.gopro.getByAssetId.mockResolvedValue(
        makeRow(assetId, { ...data, track: blueVelvet().track, trails: null }),
      );
      await expect(sut.getTrails(authStub.admin, assetId)).resolves.toEqual({ map: null });
    });
  });
});

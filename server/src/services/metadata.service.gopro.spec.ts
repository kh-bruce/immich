import { Stats } from 'node:fs';
import { AssetType, ImmichWorker } from 'src/enum.js';
import { MetadataService } from 'src/services/metadata.service.js';
import { GoproGpsPoint, GoproRaw } from 'src/utils/gopro/reader.js';
import { getGoproSearchColumns } from 'src/utils/gopro/search.js';
import { AssetFactory } from 'test/factories/asset.factory.js';
import { videoInfoStub } from 'test/fixtures/media.stub.js';
import { getForMetadataExtraction } from 'test/mappers.js';
import { ServiceMocks, newTestService } from 'test/utils.js';

const trailData = vi.hoisted(() => ({ broken: false }));
vi.mock('src/utils/gopro/trail-data.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('src/utils/gopro/trail-data.js')>();
  return {
    ...actual,
    getTrailData: () => {
      if (trailData.broken) {
        throw new Error('ENOENT: no such file or directory');
      }
      return actual.getTrailData();
    },
  };
});

const makeRaw = (raw: Partial<GoproRaw> = {}): GoproRaw => ({
  duration: 20,
  muid: 'abcd',
  settings: { MINF: 'HERO9 Black' },
  hilights: { hmmt: [3000, 5000], hlmt: [] },
  telemetryPayloads: 0,
  gps: [],
  gpsTimes: [],
  accl: [],
  gravity: [],
  audioLevel: [],
  wind: [],
  micWet: [],
  ...raw,
});

/** 20 seconds at 5 m/s, going down 2 m each second; at Whistler unless `latitude` says otherwise. */
const makeGps = (latitude = 50.1) => {
  const points: GoproGpsPoint[] = [];
  for (let index = 0; index < 20 * 18; index++) {
    const t = index / 18;
    points.push({
      t,
      latitude: latitude + t * 0.000045,
      longitude: -122.95,
      altitude: 800 - 2 * t,
      speed: 5,
      speed3d: 5,
      fix: 3,
      dop: 1.5,
    });
  }
  return points;
};

describe(`${MetadataService.name} (GoPro)`, () => {
  let sut: MetadataService;
  let mocks: ServiceMocks;

  const mockVideo = () => {
    const asset = AssetFactory.create({ type: AssetType.Video });
    mocks.assetJob.getForMetadataExtraction.mockResolvedValue(getForMetadataExtraction(asset));
    mocks.media.probe.mockResolvedValue(videoInfoStub.videoStreamH264);
    return asset;
  };

  beforeEach(() => {
    trailData.broken = false;
    ({ sut, mocks } = newTestService(MetadataService));
    mocks.metadata.readTags.mockResolvedValue({});
    mocks.config.getWorker.mockReturnValue(ImmichWorker.Microservices);

    const time = new Date('2022-01-01T00:00:00.000Z');
    mocks.storage.stat.mockResolvedValue({
      size: 123_456,
      mtime: time,
      mtimeMs: time.valueOf(),
      birthtimeMs: time.valueOf(),
    } as Stats);
  });

  afterEach(async () => {
    await sut.onShutdown();
  });

  it('should store the GoPro data of a video', async () => {
    const asset = mockVideo();
    mocks.gopro.readFile.mockResolvedValue(makeRaw({ gps: makeGps() }));

    await sut.handleMetadataExtraction({ id: asset.id });

    expect(mocks.gopro.readFile).toHaveBeenCalledWith(asset.originalPath);
    expect(mocks.gopro.delete).not.toHaveBeenCalled();
    expect(mocks.gopro.upsert).toHaveBeenCalledTimes(1);

    const row = mocks.gopro.upsert.mock.calls[0][0];
    expect(row).toMatchObject({ assetId: asset.id, hilightCount: 2, maxSpeed: 5 });
    expect(row).toMatchObject(getGoproSearchColumns(row.data));
    expect(row.distance).toBeGreaterThan(95);
    expect(row.distance).toBeLessThanOrEqual(100);
    expect(row.descent).toBeGreaterThan(38);
    expect(row.descent).toBeLessThanOrEqual(40);
    // the search columns repeat what the stored data says
    expect(row.data).toMatchObject({
      duration: 20,
      camera: { model: 'HERO9 Black' },
      hilights: [{ time: 3000 }, { time: 5000 }],
      gps: { distance: row.distance, descent: row.descent, maxSpeed: 5 },
    });
    expect(row.data.track!.t.length).toBeGreaterThan(50);
    // the track is at Whistler, so it is matched against the trails there
    expect(row.data.trails!.length).toBeGreaterThan(0);
    expect(row.data.trails![0].start).toBe(row.data.track!.t[0]);
  });

  it('should store no trails for a track outside the area of the trail data', async () => {
    const asset = mockVideo();
    mocks.gopro.readFile.mockResolvedValue(makeRaw({ gps: makeGps(45) }));

    await sut.handleMetadataExtraction({ id: asset.id });

    const row = mocks.gopro.upsert.mock.calls[0][0];
    expect(row.data.track).not.toBeNull();
    expect(row.data.trails).toBeNull();
  });

  it('should store the GoPro data without trails when the trail data cannot be read', async () => {
    const asset = mockVideo();
    trailData.broken = true;
    mocks.gopro.readFile.mockResolvedValue(makeRaw({ gps: makeGps() }));

    await sut.handleMetadataExtraction({ id: asset.id });

    const row = mocks.gopro.upsert.mock.calls[0][0];
    expect(row).toMatchObject({ assetId: asset.id, hilightCount: 2, maxSpeed: 5 });
    expect(row.data.trails).toBeNull();
    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining('Unable to read the trail data'));
  });

  it('should leave the track columns empty for a GoPro video without GPS', async () => {
    const asset = mockVideo();
    mocks.gopro.readFile.mockResolvedValue(makeRaw());

    await sut.handleMetadataExtraction({ id: asset.id });

    expect(mocks.gopro.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: asset.id, hilightCount: 2, distance: null, descent: null, maxSpeed: null }),
    );
    // and without sensors or audio, the event columns say there is nothing
    expect(mocks.gopro.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ crashCount: 0, airtimeLongest: 0, impactMax: 0, audioPeak: null }),
    );
  });

  it('should remove stored GoPro data when the video has none', async () => {
    const asset = mockVideo();
    mocks.gopro.readFile.mockResolvedValue(null);

    await sut.handleMetadataExtraction({ id: asset.id });

    expect(mocks.gopro.delete).toHaveBeenCalledWith(asset.id);
    expect(mocks.gopro.upsert).not.toHaveBeenCalled();
  });

  it('should finish the metadata job when the GoPro data cannot be read', async () => {
    const asset = mockVideo();
    mocks.gopro.readFile.mockRejectedValue(new Error('EIO: i/o error'));

    await expect(sut.handleMetadataExtraction({ id: asset.id })).resolves.toBeUndefined();

    expect(mocks.gopro.upsert).not.toHaveBeenCalled();
    expect(mocks.gopro.delete).not.toHaveBeenCalled();
    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining('Unable to read GoPro data'));
    // the rest of the metadata is stored as usual
    expect(mocks.asset.upsertExif).toHaveBeenCalled();
    expect(mocks.asset.upsertJobStatus).toHaveBeenCalledWith(expect.objectContaining({ assetId: asset.id }));
  });

  it('should finish the metadata job when the GoPro data cannot be stored', async () => {
    const asset = mockVideo();
    mocks.gopro.readFile.mockResolvedValue(makeRaw());
    mocks.gopro.upsert.mockRejectedValue(new Error('connection lost'));

    await expect(sut.handleMetadataExtraction({ id: asset.id })).resolves.toBeUndefined();

    expect(mocks.asset.upsertJobStatus).toHaveBeenCalledWith(expect.objectContaining({ assetId: asset.id }));
  });

  it('should not look for GoPro data in a photo', async () => {
    const asset = AssetFactory.create({ type: AssetType.Image });
    mocks.assetJob.getForMetadataExtraction.mockResolvedValue(getForMetadataExtraction(asset));

    await sut.handleMetadataExtraction({ id: asset.id });

    expect(mocks.gopro.readFile).not.toHaveBeenCalled();
    expect(mocks.gopro.upsert).not.toHaveBeenCalled();
    expect(mocks.gopro.delete).not.toHaveBeenCalled();
  });
});

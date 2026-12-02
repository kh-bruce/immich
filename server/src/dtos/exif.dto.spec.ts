import { mapExif } from 'src/dtos/exif.dto.js';
import { AssetExifFactory } from 'test/factories/asset-exif.factory.js';

describe('mapExif', () => {
  it('should include the frame rate of a video', () => {
    expect(mapExif(AssetExifFactory.create({ fps: 59.94 })).fps).toBe(59.94);
  });

  it('should return null as the frame rate of a photo', () => {
    expect(mapExif(AssetExifFactory.create({ fps: null })).fps).toBeNull();
  });
});

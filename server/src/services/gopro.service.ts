import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetGoproResponseDto, AssetGoproTrailsResponseDto } from 'src/dtos/gopro.dto.js';
import { Permission } from 'src/enum.js';
import { BaseService } from 'src/services/base.service.js';
import { GoproTrack } from 'src/utils/gopro/derive.js';
import { getTrailData } from 'src/utils/gopro/trail-data.js';

// how far around the track the map shows trails
const TRAIL_MAP_MARGIN_METRES = 200;
const METRES_PER_DEGREE_LATITUDE = 110_540;
const METRES_PER_DEGREE_LONGITUDE = 111_320;
// about 10 cm
const COORDINATE_DIGITS = 6;

const roundCoordinate = (value: number) => Number(value.toFixed(COORDINATE_DIGITS));

/** South, west, north and east of the track, widened by the margin. */
const getTrailMapBox = (track: GoproTrack): [number, number, number, number] => {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const [index, latitude] of track.latitude.entries()) {
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
    west = Math.min(west, track.longitude[index]);
    east = Math.max(east, track.longitude[index]);
  }
  const latitudeMargin = TRAIL_MAP_MARGIN_METRES / METRES_PER_DEGREE_LATITUDE;
  const longitudeMargin =
    TRAIL_MAP_MARGIN_METRES / (Math.cos((((south + north) / 2) * Math.PI) / 180) * METRES_PER_DEGREE_LONGITUDE);
  return [south - latitudeMargin, west - longitudeMargin, north + latitudeMargin, east + longitudeMargin];
};

@Injectable()
export class GoproService extends BaseService {
  /** What a GoPro video recorded besides picture and sound; `gopro` is null for any other asset. */
  async getForAsset(auth: AuthDto, id: string): Promise<AssetGoproResponseDto> {
    await this.requireAccess({ auth, permission: Permission.AssetRead, ids: [id] });
    const row = await this.goproRepository.getByAssetId(id);
    return { gopro: row?.data ?? null };
  }

  /** The trails and lifts around the track of a GoPro video, for its map; `map` is null when it has no trails. */
  async getTrails(auth: AuthDto, id: string): Promise<AssetGoproTrailsResponseDto> {
    await this.requireAccess({ auth, permission: Permission.AssetRead, ids: [id] });
    const row = await this.goproRepository.getByAssetId(id);
    // trails are null for a video without a track and for one outside the area of the trail data
    if (!row?.data.track || !row.data.trails) {
      return { map: null };
    }

    const { snapshot, network } = getTrailData();
    const ways = network.within(getTrailMapBox(row.data.track));
    return {
      map: {
        source: snapshot.source,
        date: snapshot.date,
        ways: ways.map(({ id, kind, type, name, difficulty, points }) => ({
          id,
          kind,
          type,
          name,
          difficulty,
          latitude: points.map(([latitude]) => roundCoordinate(latitude)),
          longitude: points.map(([, longitude]) => roundCoordinate(longitude)),
        })),
      },
    };
  }
}

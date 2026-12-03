import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetGoproResponseDto, AssetGoproTrailsResponseDto } from 'src/dtos/gopro.dto.js';
import { ApiTag, Permission } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { GoproService } from 'src/services/gopro.service.js';
import { UUIDParamDto } from 'src/validation.js';

// Kept apart from AssetController so that upgrades of Immich do not touch it.
@ApiTags(ApiTag.Assets)
@Controller('assets')
export class GoproController {
  constructor(private service: GoproService) {}

  @Get(':id/gopro')
  @Authenticated({ permission: Permission.AssetRead })
  @Endpoint({
    summary: 'Retrieve asset GoPro data',
    description:
      'Retrieve the HiLights, GPS track and sensor events that a GoPro camera recorded in the specified video. ' +
      'The `gopro` property is null for an asset without GoPro data.',
    history: new HistoryBuilder().added('v3.4.2').alpha('v3.4.2'),
  })
  getAssetGopro(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<AssetGoproResponseDto> {
    return this.service.getForAsset(auth, id);
  }

  @Get(':id/gopro/trails')
  @Authenticated({ permission: Permission.AssetRead })
  @Endpoint({
    summary: 'Retrieve trails around an asset GoPro track',
    description:
      'Retrieve the trails and lifts around the GPS track of the specified GoPro video, for drawing them on its map. ' +
      'The `map` property is null when the video has no trails: no GPS track, or outside the area of the trail data.',
    history: new HistoryBuilder().added('v3.4.2').alpha('v3.4.2'),
  })
  getAssetGoproTrails(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<AssetGoproTrailsResponseDto> {
    return this.service.getTrails(auth, id);
  }
}

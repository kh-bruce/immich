import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetGoproResponseDto } from 'src/dtos/gopro.dto.js';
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
}

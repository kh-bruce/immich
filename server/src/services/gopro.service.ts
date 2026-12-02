import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetGoproResponseDto } from 'src/dtos/gopro.dto.js';
import { Permission } from 'src/enum.js';
import { BaseService } from 'src/services/base.service.js';

@Injectable()
export class GoproService extends BaseService {
  /** What a GoPro video recorded besides picture and sound; `gopro` is null for any other asset. */
  async getForAsset(auth: AuthDto, id: string): Promise<AssetGoproResponseDto> {
    await this.requireAccess({ auth, permission: Permission.AssetRead, ids: [id] });
    const row = await this.goproRepository.getByAssetId(id);
    return { gopro: row?.data ?? null };
  }
}

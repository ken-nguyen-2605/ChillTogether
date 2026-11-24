import type { IMediaRepository, MediaDiscoveryResult } from "@application/repositories";
import { mapMediaDtoToEntity, type RawMediaDto } from "@interface/mappers/dto-mappers";
import { ApiClient } from "../../network/api-client";

/**
 * Layer 4 (Frameworks & Drivers): API-backed implementation of IMediaRepository.
 */
export class ApiMediaRepository implements IMediaRepository {
  constructor(private readonly api: ApiClient) {}

  async searchUnifiedCatalog(query: string): Promise<MediaDiscoveryResult> {
    const encoded = encodeURIComponent(query.trim());
    const dto = await this.api.request<{
      top_result: RawMediaDto | null;
      songs: RawMediaDto[];
      youtube: RawMediaDto[];
    }>(`/api/v1/media?query=${encoded}`);

    return {
      topResult: dto.top_result ? mapMediaDtoToEntity(dto.top_result) : null,
      songs: dto.songs.map(mapMediaDtoToEntity),
      youtube: dto.youtube.map(mapMediaDtoToEntity),
    };
  }
}

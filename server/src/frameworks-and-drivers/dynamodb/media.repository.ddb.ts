import {
  BatchWriteCommand,
  GetCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import type { MediaItemDto } from '../../types/contracts.js';
import { DEFAULT_MEDIA_CATALOG } from '../../enterprise-business-rules/entities/index.js';
import type { IMediaCatalogRepository } from '../../application-business-rules/repositories/index.js';
import { fetchYoutubeSuggestions, searchYoutubeVideos } from '../external/youtube-proxy.js';
import { DynamoKeys } from './key-schema.js';

const MEDIA_CACHE_TTL_SECONDS = 24 * 60 * 60;

/**
 * Layer 4 (Frameworks & Drivers): DynamoDB-backed media catalog cache + YouTube API v3 proxy.
 */
export class DynamoMediaCatalogRepository implements IMediaCatalogRepository {
  private readonly defaultById = new Map<string, MediaItemDto>(
    DEFAULT_MEDIA_CATALOG.map((item) => [item.id, item]),
  );

  constructor(
    private readonly docClient: DynamoDBDocumentClient,
    private readonly tableName: string,
    private readonly youtubeApiKey: string,
  ) {}

  async searchCatalog(query: string, typeFilter?: string): Promise<MediaItemDto[]> {
    const rawQuery = query.trim();
    const normalized = rawQuery.toLowerCase();
    const filterType = (typeFilter ?? '').trim().toUpperCase();

    const localFiltered = DEFAULT_MEDIA_CATALOG.filter((item) => {
      const matchesQuery = !normalized || item.title.toLowerCase().includes(normalized);
      const matchesType = !filterType || item.type === filterType;
      return matchesQuery && matchesType;
    });

    const songs = localFiltered.filter((item) => item.type === 'SONG' || item.type === 'AUDIO');
    const localYoutube = localFiltered.filter(
      (item) => item.type === 'YOUTUBE' || item.type === 'VIDEO',
    );

    let liveYoutube: MediaItemDto[] = [];
    if (rawQuery && this.youtubeApiKey && filterType !== 'SONG' && filterType !== 'AUDIO') {
      liveYoutube = await searchYoutubeVideos(rawQuery, this.youtubeApiKey);
      if (liveYoutube.length > 0) {
        await this.registerItems(liveYoutube);
      }
    }

    const seenIds = new Set(liveYoutube.map((item) => item.id));
    const youtube = [...liveYoutube, ...localYoutube.filter((item) => !seenIds.has(item.id))];
    return [...songs, ...youtube];
  }

  async getSuggestions(query: string, maxResults = 8): Promise<string[]> {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return [];
    }

    const localSuggestions = DEFAULT_MEDIA_CATALOG.filter((item) =>
      item.title.toLowerCase().includes(normalized),
    ).map((item) => item.title);

    const remoteSuggestions = await fetchYoutubeSuggestions(query, maxResults);
    const seen = new Set<string>();
    const merged: string[] = [];

    for (const candidate of [...remoteSuggestions, ...localSuggestions]) {
      const key = candidate.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push(candidate.trim());
      }
      if (merged.length >= maxResults) {
        break;
      }
    }

    return merged;
  }

  async findById(mediaId: string): Promise<MediaItemDto | null> {
    const seedMatch = this.defaultById.get(mediaId);
    if (seedMatch) {
      return seedMatch;
    }

    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: DynamoKeys.mediaById(mediaId),
      }),
    );
    return (res.Item?.data as MediaItemDto | undefined) ?? null;
  }

  async registerItems(items: MediaItemDto[]): Promise<void> {
    if (items.length === 0) {
      return;
    }
    const ttl = Math.floor(Date.now() / 1000) + MEDIA_CACHE_TTL_SECONDS;
    for (let i = 0; i < items.length; i += 25) {
      const batch = items.slice(i, i + 25);
      await this.docClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: batch.map((item) => ({
              PutRequest: {
                Item: {
                  ...DynamoKeys.mediaById(item.id),
                  entityType: 'MEDIA',
                  ttl,
                  data: item,
                },
              },
            })),
          },
        }),
      );
    }
  }
}

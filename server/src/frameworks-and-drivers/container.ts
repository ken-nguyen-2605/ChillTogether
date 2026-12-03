import { Pool } from 'pg';
import type {
  IConnectionRepository,
  IMediaCatalogRepository,
  IRoomRepository,
} from '../application-business-rules/repositories/index.js';
import type {
  IMusicProvider,
  IRealtimeBroadcaster,
} from '../application-business-rules/services/index.js';
import {
  GetMediaSuggestionsUseCase,
  GetRoomMessagesUseCase,
  HandleChatSendUseCase,
  HandlePlaybackControlUseCase,
  HandleQueueAddUseCase,
  HandleQueueReorderUseCase,
  HandleRoomJoinUseCase,
  HandleRoomModeSwitchUseCase,
  HandleRoomPresenceUseCase,
  HandleSyncPingUseCase,
  HandleTrackChangeUseCase,
  JoinRoomByCodeUseCase,
  PostChatMessageUseCase,
  SearchMediaUseCase,
  StartRoomSessionUseCase,
} from '../application-business-rules/usecases/index.js';
import {
  MediaController,
  RealtimeController,
  RoomController,
} from '../interface-adapters/controllers/index.js';
import {
  DynamoConnectionRepository,
  DynamoMediaCatalogRepository,
  DynamoRoomRepository,
  createDynamoDocumentClient,
} from './dynamodb/index.js';
import {
  MemoryConnectionRepository,
  MemoryMediaCatalogRepository,
  MemoryRoomRepository,
} from './memory/index.js';
import { AudiusMusicProvider, NoopMusicProvider } from './external/audius-music.provider.js';
import { PostgresRoomRepository } from './postgres/index.js';

export interface ServerContainer {
  storageMode: 'dynamodb' | 'postgres' | 'memory';
  pgPool: Pool | null;
  musicProvider: IMusicProvider;
  mediaRepo: IMediaCatalogRepository;
  roomRepo: IRoomRepository;
  connectionRepo: IConnectionRepository;
  mediaController: MediaController;
  roomController: RoomController;
  createRealtimeController: (broadcaster: IRealtimeBroadcaster) => RealtimeController;
}

function createMusicProvider(): IMusicProvider {
  const providerName = (process.env.MUSIC_PROVIDER ?? 'audius').trim().toLowerCase();
  if (providerName === 'none') {
    return new NoopMusicProvider();
  }
  if (providerName && providerName !== 'audius') {
    console.warn(`[container] Unknown MUSIC_PROVIDER="${providerName}"; falling back to "audius".`);
  }

  const baseUrl = process.env.AUDIUS_API_BASE_URL?.trim();
  const appName = process.env.AUDIUS_APP_NAME?.trim();
  return new AudiusMusicProvider({
    ...(baseUrl ? { baseUrl } : {}),
    ...(appName ? { appName } : {}),
  });
}

export interface ServerContainerOptions {
  broadcaster?: IRealtimeBroadcaster;
}

/**
 * Layer 4 (Frameworks & Drivers): Composition root wiring DynamoDB (when DYNAMODB_TABLE_NAME
 * is configured), PostgreSQL (when DATABASE_URL is configured), or in-memory repositories
 * into shared Layer 2 use cases and Layer 3 controllers.
 */
export function createServerContainer(options: ServerContainerOptions = {}): ServerContainer {
  const youtubeApiKey = process.env.YOUTUBE_API_KEY?.trim() ?? '';
  const dynamoTableName = process.env.DYNAMODB_TABLE_NAME?.trim() ?? '';
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';

  const musicProvider = createMusicProvider();

  const isDynamo = Boolean(dynamoTableName);
  const docClient = isDynamo ? createDynamoDocumentClient() : null;
  const pgPool =
    !isDynamo && databaseUrl
      ? new Pool({
          connectionString: databaseUrl,
          connectionTimeoutMillis: 10000,
        })
      : null;

  const mediaRepo: IMediaCatalogRepository =
    isDynamo && docClient
      ? new DynamoMediaCatalogRepository(docClient, dynamoTableName, youtubeApiKey, musicProvider)
      : new MemoryMediaCatalogRepository(youtubeApiKey, musicProvider);

  const roomRepo: IRoomRepository =
    isDynamo && docClient
      ? new DynamoRoomRepository(docClient, dynamoTableName)
      : pgPool
        ? new PostgresRoomRepository(pgPool)
        : new MemoryRoomRepository();

  const connectionRepo: IConnectionRepository =
    isDynamo && docClient
      ? new DynamoConnectionRepository(docClient, dynamoTableName)
      : new MemoryConnectionRepository();

  const mediaController = new MediaController(
    new SearchMediaUseCase(mediaRepo),
    new GetMediaSuggestionsUseCase(mediaRepo),
  );

  const roomController = new RoomController(
    new StartRoomSessionUseCase(roomRepo, mediaRepo),
    new JoinRoomByCodeUseCase(roomRepo),
    new PostChatMessageUseCase(roomRepo, options.broadcaster),
    new GetRoomMessagesUseCase(roomRepo),
  );

  const createRealtimeController = (broadcaster: IRealtimeBroadcaster): RealtimeController =>
    new RealtimeController(
      new HandleRoomJoinUseCase(roomRepo),
      new HandleRoomPresenceUseCase(roomRepo),
      new HandlePlaybackControlUseCase(roomRepo, broadcaster),
      new HandleQueueAddUseCase(roomRepo, mediaRepo, broadcaster),
      new HandleQueueReorderUseCase(roomRepo, broadcaster),
      new HandleChatSendUseCase(roomRepo, broadcaster),
      new HandleRoomModeSwitchUseCase(roomRepo, broadcaster),
      new HandleSyncPingUseCase(),
      new HandleTrackChangeUseCase(roomRepo, mediaRepo, broadcaster),
    );

  return {
    storageMode: isDynamo ? 'dynamodb' : pgPool ? 'postgres' : 'memory',
    pgPool,
    musicProvider,
    mediaRepo,
    roomRepo,
    connectionRepo,
    mediaController,
    roomController,
    createRealtimeController,
  };
}

import { Pool } from 'pg';
import type {
  IConnectionRepository,
  IMediaCatalogRepository,
  IRoomRepository,
  IUserRepository,
} from '../application-business-rules/repositories/index.js';
import type {
  IMusicProvider,
  IRealtimeBroadcaster,
  ITokenService,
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
  IssueAuthTokenUseCase,
  JoinRoomByCodeUseCase,
  PostChatMessageUseCase,
  ResendSignUpOtpUseCase,
  SearchMediaUseCase,
  SignUpUseCase,
  StartRoomSessionUseCase,
  VerifyOtpUseCase,
} from '../application-business-rules/usecases/index.js';
import {
  AuthController,
  MediaController,
  RealtimeController,
  RoomController,
} from '../interface-adapters/controllers/index.js';
import {
  DynamoConnectionRepository,
  DynamoMediaCatalogRepository,
  DynamoRoomRepository,
  DynamoUserRepository,
  createDynamoDocumentClient,
} from './dynamodb/index.js';
import {
  MemoryConnectionRepository,
  MemoryMediaCatalogRepository,
  MemoryRoomRepository,
  MemoryUserRepository,
} from './memory/index.js';
import { AudiusMusicProvider, NoopMusicProvider } from './external/audius-music.provider.js';
import { PostgresRoomRepository, PostgresUserRepository } from './postgres/index.js';
import { SmtpOtpEmailSender } from './external/smtp-otp-email.service.js';
import { JwtTokenService } from './security/jwt-token.service.js';

export interface ServerContainer {
  storageMode: 'dynamodb' | 'postgres' | 'memory';
  pgPool: Pool | null;
  allowDevGuestAuth: boolean;
  tokenService: ITokenService;
  musicProvider: IMusicProvider;
  userRepo: IUserRepository;
  mediaRepo: IMediaCatalogRepository;
  roomRepo: IRoomRepository;
  connectionRepo: IConnectionRepository;
  authController: AuthController;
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
  const jwtSecret = process.env.JWT_SECRET ?? 'dev-only-secret-change-in-env';
  const youtubeApiKey = process.env.YOUTUBE_API_KEY?.trim() ?? '';
  const allowDevGuestAuth = process.env.ALLOW_DEV_GUEST_AUTH === 'true';
  const dynamoTableName = process.env.DYNAMODB_TABLE_NAME?.trim() ?? '';
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';

  const tokenService = new JwtTokenService(jwtSecret);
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

  const userRepo: IUserRepository =
    isDynamo && docClient
      ? new DynamoUserRepository(docClient, dynamoTableName)
      : pgPool
        ? new PostgresUserRepository(pgPool)
        : new MemoryUserRepository();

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

  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const emailSender = new SmtpOtpEmailSender({
    host: process.env.SMTP_HOST?.trim() ?? '',
    port: smtpPort,
    secure: process.env.SMTP_SECURE === 'true' || smtpPort === 465,
    user: process.env.SMTP_USER?.trim() ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || '',
  });
  const authController = new AuthController(
    new SignUpUseCase(userRepo, emailSender),
    new VerifyOtpUseCase(userRepo, tokenService),
    new IssueAuthTokenUseCase(userRepo, tokenService),
    new ResendSignUpOtpUseCase(userRepo, emailSender),
  );

  const mediaController = new MediaController(
    new SearchMediaUseCase(mediaRepo),
    new GetMediaSuggestionsUseCase(mediaRepo),
  );

  const roomController = new RoomController(
    new StartRoomSessionUseCase(roomRepo, mediaRepo),
    new JoinRoomByCodeUseCase(roomRepo),
    new PostChatMessageUseCase(roomRepo, options.broadcaster, userRepo),
    new GetRoomMessagesUseCase(roomRepo),
  );

  const createRealtimeController = (broadcaster: IRealtimeBroadcaster): RealtimeController =>
    new RealtimeController(
      new HandleRoomJoinUseCase(roomRepo),
      new HandleRoomPresenceUseCase(roomRepo),
      new HandlePlaybackControlUseCase(roomRepo, broadcaster),
      new HandleQueueAddUseCase(roomRepo, mediaRepo, broadcaster),
      new HandleQueueReorderUseCase(roomRepo, broadcaster),
      new HandleChatSendUseCase(roomRepo, broadcaster, userRepo),
      new HandleRoomModeSwitchUseCase(roomRepo, broadcaster),
      new HandleSyncPingUseCase(),
    );

  return {
    storageMode: isDynamo ? 'dynamodb' : pgPool ? 'postgres' : 'memory',
    pgPool,
    allowDevGuestAuth,
    tokenService,
    musicProvider,
    userRepo,
    mediaRepo,
    roomRepo,
    connectionRepo,
    authController,
    mediaController,
    roomController,
    createRealtimeController,
  };
}

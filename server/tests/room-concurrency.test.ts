import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { Pool } from 'pg';
import {
  HandleQueueAddUseCase,
  HandleQueueReorderUseCase,
} from '../src/application-business-rules/usecases/realtime.usecases.js';
import { StartRoomSessionUseCase } from '../src/application-business-rules/usecases/room.usecases.js';
import type {
  IMediaCatalogRepository,
  IRoomRepository,
} from '../src/application-business-rules/repositories/index.js';
import {
  generateInviteCode,
  type RoomRuntimeState,
} from '../src/enterprise-business-rules/entities/room.entity.js';
import type { MediaItemDto } from '../src/types/contracts.js';
import { MemoryRoomRepository } from '../src/frameworks-and-drivers/memory/room.repository.memory.js';
import {
  DynamoRoomRepository,
  MAX_ROOM_UPDATE_ATTEMPTS,
} from '../src/frameworks-and-drivers/dynamodb/room.repository.ddb.js';
import { PostgresRoomRepository } from '../src/frameworks-and-drivers/postgres/room.repository.pg.js';

type Item = Record<string, unknown>;

/**
 * In-memory stand-in for the DynamoDB DocumentClient. It supports exactly the commands and
 * condition expressions the room repository sends, and like DynamoDB it checks a condition and
 * writes the item in one step. Every call first yields to the event loop, so concurrent callers
 * all read before any of them writes.
 */
class FakeDocumentClient {
  readonly items = new Map<string, Item>();
  conditionalFailures = 0;
  /** When true, every conditional put fails, as if the room never stopped changing. */
  failAllConditionalPuts = false;

  async send(command: unknown): Promise<unknown> {
    await new Promise((resolve) => setImmediate(resolve));

    if (command instanceof GetCommand) {
      const item = this.items.get(keyOf(command.input.Key as Item));
      return { Item: item ? structuredClone(item) : undefined };
    }
    if (command instanceof PutCommand) {
      const input = command.input;
      const key = keyOf(input.Item as Item);
      if (input.ConditionExpression && !this.conditionHolds(key, input)) {
        this.conditionalFailures += 1;
        throw Object.assign(new Error('The conditional request failed'), {
          name: 'ConditionalCheckFailedException',
        });
      }
      this.items.set(key, structuredClone(input.Item as Item));
      return {};
    }
    if (command instanceof UpdateCommand) {
      const input = command.input;
      assert.equal(
        input.UpdateExpression,
        'SET #data = :data, GSI1PK = :gsi1pk, GSI1SK = :gsi1sk, entityType = :entityType ADD #version :one',
      );
      const key = keyOf(input.Key as Item);
      const values = input.ExpressionAttributeValues as Item;
      const existing = this.items.get(key);
      this.items.set(key, {
        ...(input.Key as Item),
        data: structuredClone(values[':data']),
        GSI1PK: values[':gsi1pk'],
        GSI1SK: values[':gsi1sk'],
        entityType: values[':entityType'],
        version: ((existing?.version as number | undefined) ?? 0) + 1,
      });
      return {};
    }
    if (command instanceof DeleteCommand) {
      this.items.delete(keyOf(command.input.Key as Item));
      return {};
    }
    if (command instanceof QueryCommand) {
      const values = command.input.ExpressionAttributeValues as Item;
      const matches = [...this.items.values()].filter(
        (item) => item.GSI1PK === values[':pk'] && item.GSI1SK === values[':sk'],
      );
      return { Items: matches.map((item) => structuredClone(item)) };
    }
    throw new Error(`FakeDocumentClient does not support ${String(command)}`);
  }

  private conditionHolds(key: string, input: PutCommand['input']): boolean {
    if (this.failAllConditionalPuts) {
      return false;
    }
    const existing = this.items.get(key);
    switch (input.ConditionExpression) {
      case 'attribute_not_exists(PK)':
        return !existing;
      case 'attribute_exists(PK) AND attribute_not_exists(#version)':
        return Boolean(existing) && existing!.version === undefined;
      case '#version = :expectedVersion':
        return (
          Boolean(existing) &&
          existing!.version === (input.ExpressionAttributeValues as Item)[':expectedVersion']
        );
      default:
        throw new Error(`Unexpected condition: ${input.ConditionExpression}`);
    }
  }
}

function keyOf(item: Item): string {
  return `${String(item.PK)}|${String(item.SK)}`;
}

function makeDynamoRepo() {
  const client = new FakeDocumentClient();
  const repo = new DynamoRoomRepository(client as unknown as DynamoDBDocumentClient, 'test-table');
  return { client, repo };
}

function makeSong(id: string): MediaItemDto {
  return {
    id,
    title: `Song ${id}`,
    type: 'SONG',
    stream_url: `https://example.com/${id}.mp3`,
    duration_ms: 180_000,
    thumbnail_url: null,
  };
}

const catalog = Array.from({ length: 12 }, (_, i) => makeSong(`song_${i}`));
const catalogById = new Map(catalog.map((item) => [item.id, item]));
const mediaRepo: IMediaCatalogRepository = {
  findById: async (id) => catalogById.get(id) ?? null,
  searchCatalog: async () => catalog,
};
const broadcaster = { broadcastToRoom: async () => {} };

function makeRoom(groupId: string, queueMediaIds: string[] = []): RoomRuntimeState {
  return {
    sessionId: `sess_${groupId}`,
    groupId,
    // Random: PostgreSQL enforces unique invite codes across rooms.
    inviteCode: generateInviteCode(),
    hostUserId: 'guest_host_0001',
    sessionType: 'MUSIC',
    currentMedia: catalog[0],
    isPlaying: true,
    playbackPositionMs: 0,
    updatedAtMs: Date.now(),
    activeParticipantCount: 2,
    queue: queueMediaIds.map((mediaId, position) => ({
      id: `q_${mediaId}`,
      media_id: mediaId,
      title: `Song ${mediaId}`,
      requester_id: 'guest_host_0001',
      position,
    })),
  };
}

/** Ten members add a song at the same moment; every song must end up in the queue once. */
async function assertConcurrentAddsAreKept(repo: IRoomRepository, groupId: string) {
  await repo.saveRoom(makeRoom(groupId));
  const addToQueue = new HandleQueueAddUseCase(repo, mediaRepo, broadcaster);
  const added = catalog.slice(1, 11);

  await Promise.all(
    added.map((media, i) =>
      addToQueue.execute({
        userId: `guest_member_${i}`,
        payload: { group_id: groupId, media_id: media.id, requester_id: `guest_member_${i}` },
      }),
    ),
  );

  const room = await repo.findByGroupId(groupId);
  assert.ok(room);
  assert.deepEqual(
    room.queue.map((item) => item.media_id).sort(),
    added.map((media) => media.id).sort(),
  );
  assert.deepEqual(
    room.queue.map((item) => item.position),
    added.map((_, i) => i),
  );
}

/** A reorder and an add at the same moment: the move and the new song are both kept. */
async function assertReorderAndAddAreBothKept(repo: IRoomRepository, groupId: string) {
  await repo.saveRoom(makeRoom(groupId, ['song_1', 'song_2', 'song_3']));
  const addToQueue = new HandleQueueAddUseCase(repo, mediaRepo, broadcaster);
  const reorder = new HandleQueueReorderUseCase(repo, broadcaster);

  await Promise.all([
    reorder.execute({ payload: { group_id: groupId, from_index: 0, to_index: 2 } }),
    addToQueue.execute({
      userId: 'guest_member_1',
      payload: { group_id: groupId, media_id: 'song_4', requester_id: 'guest_member_1' },
    }),
  ]);

  const room = await repo.findByGroupId(groupId);
  assert.ok(room);
  // Either order gives the same result: [2, 3, 1] from the move, with 4 appended.
  assert.deepEqual(
    room.queue.map((item) => item.media_id),
    ['song_2', 'song_3', 'song_1', 'song_4'],
  );
}

/** Two members start a session for the same new group at once: exactly one wins. */
async function assertOnlyOneSessionStarts(repo: IRoomRepository, groupId: string) {
  const start = new StartRoomSessionUseCase(repo, mediaRepo);
  const results = await Promise.allSettled(
    ['song_1', 'song_2'].map((mediaId, i) =>
      start.execute({
        groupId,
        hostUserId: `guest_host_${i}000`,
        body: {
          media_id: mediaId,
          session_type: 'MUSIC',
          initial_position_ms: 0,
          permission_mode: 'ALL_MEMBERS',
        },
      }),
    ),
  );

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal((rejected[0] as PromiseRejectedResult).reason.code, 'SESSION_ALREADY_ACTIVE');

  const winner = (fulfilled[0] as PromiseFulfilledResult<{ current_media: MediaItemDto | null }>)
    .value;
  const room = await repo.findByGroupId(groupId);
  assert.equal(room?.currentMedia?.id, winner.current_media?.id);
}

test('memory: concurrent queue adds are all kept', async () => {
  await assertConcurrentAddsAreKept(new MemoryRoomRepository(), 'grp_mem_adds');
});

test('memory: a concurrent reorder and add are both kept', async () => {
  await assertReorderAndAddAreBothKept(new MemoryRoomRepository(), 'grp_mem_reorder');
});

test('memory: only one of two concurrent session starts succeeds', async () => {
  await assertOnlyOneSessionStarts(new MemoryRoomRepository(), 'grp_mem_start');
});

test('memory: updates of one room run one at a time even when the mutation awaits', async () => {
  const repo = new MemoryRoomRepository();
  await repo.saveRoom(makeRoom('grp_mem_lock'));
  const order: string[] = [];

  await Promise.all([
    repo.updateRoom('grp_mem_lock', async (room) => {
      order.push('first:start');
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('first:end');
      room!.playbackPositionMs = 1000;
      return { room, result: undefined };
    }),
    repo.updateRoom('grp_mem_lock', (room) => {
      order.push('second');
      assert.equal(room!.playbackPositionMs, 1000);
      return { room, result: undefined };
    }),
  ]);

  assert.deepEqual(order, ['first:start', 'first:end', 'second']);
});

test('memory: a failed mutation leaves the stored room unchanged', async () => {
  const repo = new MemoryRoomRepository();
  await repo.saveRoom(makeRoom('grp_mem_throw'));

  await assert.rejects(
    repo.updateRoom('grp_mem_throw', (room) => {
      room!.queue = [];
      throw new Error('validation failed');
    }),
    /validation failed/,
  );
  // The lock is released after a failure.
  await repo.updateRoom('grp_mem_throw', () => ({ room: null, result: undefined }));
  assert.equal((await repo.findByGroupId('grp_mem_throw'))?.currentMedia?.id, 'song_0');
});

test('DynamoDB: concurrent queue adds conflict, retry, and are all kept', async () => {
  const { client, repo } = makeDynamoRepo();
  await assertConcurrentAddsAreKept(repo, 'grp_ddb_adds');

  assert.ok(client.conditionalFailures > 0, 'expected the concurrent writes to conflict');
  // One version for the initial save plus one per successful add.
  assert.equal(client.items.get('ROOM#grp_ddb_adds|STATE')?.version, 11);
});

test('DynamoDB: a concurrent reorder and add are both kept', async () => {
  const { repo } = makeDynamoRepo();
  await assertReorderAndAddAreBothKept(repo, 'grp_ddb_reorder');
});

test('DynamoDB: only one of two concurrent session starts succeeds', async () => {
  const { repo } = makeDynamoRepo();
  await assertOnlyOneSessionStarts(repo, 'grp_ddb_start');
});

test('DynamoDB: gives up with ROOM_UPDATE_CONFLICT when every write conflicts', async () => {
  const { client, repo } = makeDynamoRepo();
  await repo.saveRoom(makeRoom('grp_ddb_busy'));
  client.failAllConditionalPuts = true;

  await assert.rejects(repo.updateParticipantCount('grp_ddb_busy', 3), {
    code: 'ROOM_UPDATE_CONFLICT',
    statusCode: 409,
  });
  assert.equal(client.conditionalFailures, MAX_ROOM_UPDATE_ATTEMPTS);
  assert.equal((await repo.findByGroupId('grp_ddb_busy'))?.activeParticipantCount, 2);
});

test('DynamoDB: a room deleted during an update is reported as not found', async () => {
  const { client, repo } = makeDynamoRepo();
  await repo.saveRoom(makeRoom('grp_ddb_gone'));
  let calls = 0;

  await assert.rejects(
    repo.updateRoom('grp_ddb_gone', (room) => {
      calls += 1;
      if (calls === 1) {
        // The last member leaves while this update is in flight.
        client.items.delete('ROOM#grp_ddb_gone|STATE');
      }
      if (!room) {
        throw Object.assign(new Error('Active room not found.'), { code: 'ROOM_NOT_FOUND' });
      }
      return { room, result: undefined };
    }),
    { code: 'ROOM_NOT_FOUND' },
  );
  assert.equal(calls, 2);
  assert.equal(client.items.size, 0);
});

test('DynamoDB: rooms written before versioning are updated and get a version', async () => {
  const { client, repo } = makeDynamoRepo();
  const room = makeRoom('grp_ddb_legacy');
  client.items.set('ROOM#grp_ddb_legacy|STATE', {
    PK: 'ROOM#grp_ddb_legacy',
    SK: 'STATE',
    GSI1PK: `INVITE#${room.inviteCode}`,
    GSI1SK: 'ROOM',
    entityType: 'ROOM',
    data: room,
  });

  await repo.updateParticipantCount('grp_ddb_legacy', 3);

  const stored = client.items.get('ROOM#grp_ddb_legacy|STATE');
  assert.equal(stored?.version, 1);
  assert.equal((stored?.data as RoomRuntimeState).activeParticipantCount, 3);
});

test(
  'PostgreSQL: concurrent queue adds, reorders, and session starts are serialized',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const repo = new PostgresRoomRepository(pool);
    const suffix = Date.now();
    const groups = [`grp_pg_adds_${suffix}`, `grp_pg_reorder_${suffix}`, `grp_pg_start_${suffix}`];
    try {
      await assertConcurrentAddsAreKept(repo, groups[0]);
      await assertReorderAndAddAreBothKept(repo, groups[1]);
      await assertOnlyOneSessionStarts(repo, groups[2]);
    } finally {
      for (const groupId of groups) {
        await repo.deleteRoom(groupId);
      }
      await pool.end();
    }
  },
);

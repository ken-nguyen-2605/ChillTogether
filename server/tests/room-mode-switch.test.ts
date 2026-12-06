import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import {
  HandleQueueAddUseCase,
  HandleRoomJoinUseCase,
  HandleRoomModeSwitchUseCase,
  HandleTrackChangeUseCase,
} from '../src/application-business-rules/usecases/realtime.usecases.js';
import type { IMediaCatalogRepository } from '../src/application-business-rules/repositories/index.js';
import type { MediaItemDto } from '../src/types/contracts.js';
import type { RoomRuntimeState } from '../src/enterprise-business-rules/entities/room.entity.js';
import { MemoryRoomRepository } from '../src/frameworks-and-drivers/memory/room.repository.memory.js';
import type { RoomModeSwitchPayload } from '../src/types/contracts.js';
import { RoomSession } from '../../mobile/src/enterprise-business-rules/entities/room-session.entity.js';
import { MediaItem } from '../../mobile/src/enterprise-business-rules/entities/media-item.entity.js';
import { ChangeRoomTypeInteractor } from '../../mobile/src/application-business-rules/interactors/change-room-type.interactor.js';
import type {
  IRoomSyncRepository,
  ISongQueueRepository,
} from '../../mobile/src/application-business-rules/repositories/index.js';

function makeRoom(): RoomRuntimeState {
  return {
    sessionId: 'session_1',
    groupId: 'group_1',
    inviteCode: 'CHILL1',
    hostUserId: 'host_1',
    sessionType: 'MUSIC',
    currentMedia: {
      id: 'song_1',
      title: 'Test song',
      type: 'SONG',
      stream_url: 'https://example.com/song.mp3',
      duration_ms: 180_000,
      thumbnail_url: null,
    },
    isPlaying: true,
    playbackPositionMs: 30_000,
    updatedAtMs: Date.now(),
    activeParticipantCount: 2,
    queue: [
      {
        id: 'queue_1',
        media_id: 'song_1',
        title: 'Test song',
        requester_id: 'host_1',
        position: 0,
      },
    ],
  };
}

async function setup(room = makeRoom()) {
  const repo = new MemoryRoomRepository();
  await repo.saveRoom(room);
  const broadcastToRoom = mock.fn(
    async (_groupId: string, _event: string, _payload: unknown) => {},
  );
  const usecase = new HandleRoomModeSwitchUseCase(repo, { broadcastToRoom });
  return { room, repo, usecase, broadcastToRoom };
}

for (const targetMode of ['YOUTUBE', 'MUSIC'] as const) {
  test(`switching to ${targetMode} resets playback and preserves the room and chat`, async () => {
    const initial = makeRoom();
    initial.sessionType = targetMode === 'MUSIC' ? 'YOUTUBE' : 'MUSIC';
    if (initial.sessionType === 'YOUTUBE' && initial.currentMedia) {
      initial.currentMedia.type = 'YOUTUBE';
      initial.queue = [];
    }
    const { repo, usecase, broadcastToRoom } = await setup(initial);
    const message = {
      id: 'message_1',
      client_message_id: 'client_1',
      group_id: initial.groupId,
      sender_id: 'member_1',
      content: 'Still here',
      msg_type: 'TEXT' as const,
      created_at: new Date().toISOString(),
    };
    await repo.saveMessage(message);

    const result = await usecase.execute({
      userId: 'member_1',
      payload: {
        group_id: initial.groupId,
        target_mode: targetMode,
        triggered_by: 'forged_user',
      },
    });

    const updated = await repo.findByInviteCode(initial.inviteCode);
    assert.ok(updated);
    assert.equal(updated.sessionType, targetMode);
    assert.equal(updated.currentMedia, null);
    assert.equal(updated.isPlaying, false);
    assert.equal(updated.playbackPositionMs, 0);
    assert.deepEqual(updated.queue, []);
    assert.equal(updated.sessionId, initial.sessionId);
    assert.equal(updated.hostUserId, initial.hostUserId);
    assert.equal(updated.activeParticipantCount, 2);
    assert.deepEqual(await repo.listMessages(initial.groupId), [message]);
    assert.equal(result.triggered_by, 'member_1');
    assert.equal(broadcastToRoom.mock.callCount(), 1);
    assert.deepEqual(broadcastToRoom.mock.calls[0].arguments, [
      initial.groupId,
      'room:mode_switched',
      {
        group_id: initial.groupId,
        session_type: targetMode,
        triggered_by: 'member_1',
        server_timestamp_ms: updated.updatedAtMs,
      },
    ]);

    const snapshot = await new HandleRoomJoinUseCase(repo).execute({
      userId: 'reconnecting_member',
      payload: { group_id: initial.groupId },
    });
    assert.equal(snapshot.sync_state?.session_type, targetMode);
    assert.equal(snapshot.sync_state?.current_media, null);
    assert.equal(snapshot.sync_state?.is_playing, false);
    assert.deepEqual(snapshot.queue, []);
  });
}

test('repeating the current mode leaves media and queue untouched', async () => {
  const { room, repo, usecase, broadcastToRoom } = await setup();
  await usecase.execute({
    userId: room.hostUserId,
    payload: {
      group_id: room.groupId,
      target_mode: 'MUSIC',
      triggered_by: room.hostUserId,
    },
  });
  assert.deepEqual(await repo.findByGroupId(room.groupId), room);
  assert.equal(broadcastToRoom.mock.callCount(), 0);
});

test('invalid modes and missing rooms are rejected without broadcasting', async () => {
  const { room, usecase, broadcastToRoom } = await setup();
  await assert.rejects(
    usecase.execute({
      userId: room.hostUserId,
      payload: {
        group_id: room.groupId,
        target_mode: 'INVALID',
      } as unknown as RoomModeSwitchPayload,
    }),
    { code: 'INVALID_REQUEST' },
  );
  await assert.rejects(
    usecase.execute({
      userId: room.hostUserId,
      payload: {
        group_id: 'missing',
        target_mode: 'YOUTUBE',
        triggered_by: room.hostUserId,
      },
    }),
    { code: 'ROOM_NOT_FOUND' },
  );
  assert.equal(broadcastToRoom.mock.callCount(), 0);
});

test('a failed save does not change the room or broadcast a mode switch', async () => {
  const { room, repo, usecase, broadcastToRoom } = await setup();
  mock.method(repo, 'saveRoom', async () => {
    throw new Error('Database unavailable');
  });
  await assert.rejects(
    usecase.execute({
      userId: room.hostUserId,
      payload: {
        group_id: room.groupId,
        target_mode: 'YOUTUBE',
        triggered_by: room.hostUserId,
      },
    }),
    /Database unavailable/,
  );
  assert.deepEqual(await repo.findByGroupId(room.groupId), room);
  assert.equal(broadcastToRoom.mock.callCount(), 0);
});

test('mobile applies mode changes without replacing the room identity', () => {
  const session = new RoomSession({
    sessionId: 'session_1',
    groupId: 'group_1',
    inviteCode: 'CHILL1',
    hostUserId: 'host_1',
    mode: 'MUSIC',
    currentMedia: new MediaItem({
      id: 'song_1',
      title: 'Test song',
      type: 'SONG',
      streamUrl: 'https://example.com/song.mp3',
      durationMs: 180_000,
      thumbnailUrl: null,
    }),
    isPlaying: true,
    playbackPositionMs: 30_000,
    serverTimestampMs: 1000,
    activeParticipantCount: 2,
  });
  const switched = session.withPlaybackState({
    mode: 'YOUTUBE',
    currentMedia: null,
    isPlaying: false,
    playbackPositionMs: 0,
    serverTimestampMs: 2000,
  });
  assert.equal(switched.mode, 'YOUTUBE');
  assert.equal(switched.currentMedia, null);
  assert.equal(switched.isPlaying, false);
  assert.equal(switched.playbackPositionMs, 0);
  assert.equal(switched.sessionId, session.sessionId);
  assert.equal(switched.inviteCode, session.inviteCode);
  assert.equal(switched.activeParticipantCount, 2);
  assert.equal(session.mode, 'MUSIC');
  assert.ok(session.currentMedia);

  const paused = session.withPlaybackState({
    isPlaying: false,
    playbackPositionMs: 35_000,
    serverTimestampMs: 2000,
  });
  assert.equal(paused.mode, 'MUSIC');
  assert.equal(paused.currentMedia, session.currentMedia);
});

test('mobile only clears its queue after a successful switch', async () => {
  const switchRoomMode = mock.fn(async () => {});
  const clearCachedQueue = mock.fn();
  const interactor = new ChangeRoomTypeInteractor(
    { switchRoomMode } as unknown as IRoomSyncRepository,
    { clearCachedQueue } as unknown as ISongQueueRepository,
  );
  const input = { groupId: 'group_1', targetMode: 'YOUTUBE' as const };
  await interactor.execute(input);
  assert.deepEqual(clearCachedQueue.mock.calls[0].arguments, ['group_1']);

  switchRoomMode.mock.mockImplementation(async () => {
    throw new Error('Connection lost');
  });
  await assert.rejects(interactor.execute(input), /Connection lost/);
  assert.equal(clearCachedQueue.mock.callCount(), 1);
});

test('track change NEXT advances from shared queue, PREV goes back, and empty queue autoplays a fresh song', async () => {
  const song1: MediaItemDto = {
    id: 'song_1',
    title: 'Song One',
    type: 'SONG',
    stream_url: 'https://example.com/song1.mp3',
    duration_ms: 180_000,
    thumbnail_url: null,
  };
  const song2: MediaItemDto = {
    id: 'song_2',
    title: 'Song Two',
    type: 'SONG',
    stream_url: 'https://example.com/song2.mp3',
    duration_ms: 200_000,
    thumbnail_url: null,
  };
  const song3: MediaItemDto = {
    id: 'song_3',
    title: 'Autoplay Song Three',
    type: 'SONG',
    stream_url: 'https://example.com/song3.mp3',
    duration_ms: 210_000,
    thumbnail_url: null,
  };

  const room = makeRoom();
  room.currentMedia = song1;
  room.queue = [
    {
      id: 'q_2',
      media_id: song2.id,
      title: song2.title,
      requester_id: 'host_1',
      position: 0,
    },
  ];
  const repo = new MemoryRoomRepository();
  await repo.saveRoom(room);

  const catalogById = new Map<string, MediaItemDto>([
    [song1.id, song1],
    [song2.id, song2],
    [song3.id, song3],
  ]);
  const mediaRepo: IMediaCatalogRepository = {
    findById: async (id) => catalogById.get(id) ?? null,
    searchCatalog: async () => [song1, song2, song3],
  };

  const broadcastToRoom = mock.fn(
    async (_groupId: string, _event: string, _payload: unknown) => {},
  );
  const usecase = new HandleTrackChangeUseCase(repo, mediaRepo, { broadcastToRoom });

  // 1. NEXT should pop song2 from queue and push song1 to history
  const nextResult = await usecase.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, direction: 'NEXT', expected_media_id: song1.id },
  });
  assert.equal(nextResult.state.current_media?.id, song2.id);
  assert.equal(nextResult.state.playback_position_ms, 0);
  assert.equal(nextResult.state.is_playing, true);
  const afterNext = await repo.findByGroupId(room.groupId);
  assert.equal(afterNext?.queue.length, 0);
  assert.equal(afterNext?.history?.length, 1);
  assert.equal(afterNext?.history?.[0]?.id, song1.id);

  // 2. Duplicate auto-advance with stale expected_media_id should be ignored
  const callsBeforeDuplicate = broadcastToRoom.mock.callCount();
  const duplicateResult = await usecase.execute({
    userId: 'member_2',
    payload: { group_id: room.groupId, direction: 'NEXT', expected_media_id: song1.id },
  });
  assert.equal(duplicateResult.state.current_media?.id, song2.id);
  assert.equal(broadcastToRoom.mock.callCount(), callsBeforeDuplicate);

  // 3. NEXT with empty queue should autoplay song3 (avoiding song1 & song2)
  const autoplayResult = await usecase.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, direction: 'NEXT' },
  });
  assert.equal(autoplayResult.state.current_media?.id, song3.id);

  // 4. PREV should pop song2 back from history
  const prevResult = await usecase.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, direction: 'PREV' },
  });
  assert.equal(prevResult.state.current_media?.id, song2.id);
  assert.equal(prevResult.state.playback_position_ms, 0);
});

test('updating participant count or reordering queue preserves live playback position for joiners', async () => {
  const repo = new MemoryRoomRepository();
  const startedAt = Date.now() - 40_000;
  const room = makeRoom();
  room.playbackPositionMs = 0;
  room.updatedAtMs = startedAt;
  room.isPlaying = true;
  await repo.saveRoom(room);

  await repo.updateParticipantCount(room.groupId, 2);

  const joinerSnapshot = await new HandleRoomJoinUseCase(repo).execute({
    userId: 'member_2',
    payload: { group_id: room.groupId },
  });
  assert.ok(joinerSnapshot.sync_state);
  assert.ok(
    joinerSnapshot.sync_state.playback_position_ms >= 39_500,
    `Expected live playback position >= 39500ms, got ${joinerSnapshot.sync_state.playback_position_ms}ms`,
  );
});

function makeVideo(id: string): MediaItemDto {
  return {
    id,
    title: `Video ${id}`,
    type: 'YOUTUBE',
    stream_url: `https://www.youtube.com/watch?v=${id}`,
    duration_ms: 0,
    thumbnail_url: null,
  };
}

async function setupWatchParty(catalog: MediaItemDto[]) {
  const room = makeRoom();
  room.sessionType = 'YOUTUBE';
  room.currentMedia = null;
  room.isPlaying = false;
  room.queue = [];
  const repo = new MemoryRoomRepository();
  await repo.saveRoom(room);
  const catalogById = new Map(catalog.map((item) => [item.id, item]));
  const mediaRepo: IMediaCatalogRepository = {
    findById: async (id) => catalogById.get(id) ?? null,
    searchCatalog: async () => catalog,
  };
  const broadcastToRoom = mock.fn(
    async (_groupId: string, _event: string, _payload: unknown) => {},
  );
  const broadcaster = { broadcastToRoom };
  return {
    room,
    repo,
    broadcastToRoom,
    addToQueue: new HandleQueueAddUseCase(repo, mediaRepo, broadcaster),
    changeTrack: new HandleTrackChangeUseCase(repo, mediaRepo, broadcaster),
  };
}

test('watch party queue: first video starts immediately, later ones queue, songs are rejected', async () => {
  const song: MediaItemDto = { ...makeVideo('song_x'), type: 'SONG' };
  const { room, repo, broadcastToRoom, addToQueue } = await setupWatchParty([
    makeVideo('v1'),
    makeVideo('v2'),
    song,
  ]);

  const first = await addToQueue.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, media_id: 'v1' },
  });
  assert.deepEqual(first.queue, []);
  const afterFirst = await repo.findByGroupId(room.groupId);
  assert.equal(afterFirst?.currentMedia?.id, 'v1');
  assert.equal(afterFirst?.isPlaying, true);
  const stateEvent = broadcastToRoom.mock.calls.find(
    (call) => call.arguments[1] === 'session:state_updated',
  );
  assert.equal(
    (stateEvent?.arguments[2] as { current_media: MediaItemDto }).current_media.id,
    'v1',
  );

  const second = await addToQueue.execute({
    userId: 'member_2',
    payload: { group_id: room.groupId, media_id: 'v2' },
  });
  assert.deepEqual(
    second.queue.map((item) => item.media_id),
    ['v2'],
  );
  assert.equal((await repo.findByGroupId(room.groupId))?.currentMedia?.id, 'v1');

  await assert.rejects(
    addToQueue.execute({
      userId: 'member_2',
      payload: { group_id: room.groupId, media_id: song.id },
    }),
    { code: 'INVALID_MEDIA_ID' },
  );
});

test('watch party track change: plays the queue, clears the stage when the last video ends', async () => {
  const { room, repo, addToQueue, changeTrack } = await setupWatchParty([
    makeVideo('v1'),
    makeVideo('v2'),
  ]);
  await addToQueue.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, media_id: 'v1' },
  });
  await addToQueue.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, media_id: 'v2' },
  });

  const advanced = await changeTrack.execute({
    userId: 'host_1',
    payload: {
      group_id: room.groupId,
      direction: 'NEXT',
      expected_media_id: 'v1',
    },
  });
  assert.equal(advanced.state.current_media?.id, 'v2');
  assert.deepEqual(advanced.queue, []);

  // Manual NEXT with nothing queued keeps the current video playing.
  const manual = await changeTrack.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, direction: 'NEXT' },
  });
  assert.equal(manual.state.current_media?.id, 'v2');

  // The last video finishing clears the stage instead of autoplaying a random song.
  const ended = await changeTrack.execute({
    userId: 'host_1',
    payload: {
      group_id: room.groupId,
      direction: 'NEXT',
      expected_media_id: 'v2',
    },
  });
  assert.equal(ended.state.current_media, null);
  assert.equal(ended.state.is_playing, false);
  assert.equal((await repo.findByGroupId(room.groupId))?.currentMedia, null);
});

test('switching modes clears PREV history so it cannot replay media from the other mode', async () => {
  const room = makeRoom();
  room.history = [{ ...room.currentMedia!, id: 'old_song' }];
  const { repo, usecase } = await setup(room);
  await usecase.execute({
    userId: 'host_1',
    payload: { group_id: room.groupId, target_mode: 'YOUTUBE' },
  });
  assert.deepEqual((await repo.findByGroupId(room.groupId))?.history, []);
});

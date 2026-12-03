import assert from "node:assert/strict";
import { test } from "node:test";
import { DevicePreferencesRepository } from "../src/frameworks-and-drivers/repositories/local/device-preferences.repository";
import { ApiClient } from "../src/frameworks-and-drivers/network/api-client";

function storage() {
  const values = new Map<string, string>();
  return {
    values,
    async getItemAsync(key: string) {
      return values.get(key) ?? null;
    },
    async setItemAsync(key: string, value: string) {
      values.set(key, value);
    },
  };
}

test("a device retains its guest identity across concurrent calls and app restarts", async () => {
  const device = storage();
  const preferences = new DevicePreferencesRepository(device);
  const ids = await Promise.all([preferences.getGuestId(), preferences.getGuestId()]);
  assert.match(ids[0], /^guest_[a-z0-9_-]{8,64}$/);
  assert.equal(ids[0], ids[1]);
  assert.equal(await new DevicePreferencesRepository(device).getGuestId(), ids[0]);
  assert.notEqual(await new DevicePreferencesRepository(storage()).getGuestId(), ids[0]);
});

test("invalid stored identities are replaced and unavailable storage keeps an in-memory identity", async () => {
  const device = storage();
  device.values.set("chilltogether_guest_id", "usr_dev_guest");
  assert.match(await new DevicePreferencesRepository(device).getGuestId(), /^guest_/);
  const unavailable = new DevicePreferencesRepository({
    async getItemAsync() {
      throw new Error("Unavailable");
    },
    async setItemAsync() {
      throw new Error("Unavailable");
    },
  });
  assert.equal(await unavailable.getGuestId(), await unavailable.getGuestId());
});

test("YouTube settings survive reopening and remain independent of the guest identity", async () => {
  const device = storage();
  device.values.set("chilltogether_yt_landscape_chat", "OPTION_B_AUTO_ROTATE_PORTRAIT");
  const preferences = new DevicePreferencesRepository(device);
  const id = await preferences.getGuestId();
  assert.equal(await preferences.getYoutubeChatPreference(), "OPTION_B_AUTO_ROTATE_PORTRAIT");
  await preferences.saveYoutubeChatPreference("OPTION_A_HIDE_VIDEO");
  const reopened = new DevicePreferencesRepository(device);
  assert.equal(await reopened.getYoutubeChatPreference(), "OPTION_A_HIDE_VIDEO");
  assert.equal(await reopened.getGuestId(), id);
});

test("guest requests send one device identity and propagate server errors without retrying", async (t) => {
  const calls: Record<string, string>[] = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls.push(init?.headers as Record<string, string>);
    return Response.json(
      { error: { code: "ROOM_NOT_FOUND", message: "Room not found." } },
      { status: 404 },
    );
  });
  const api = new ApiClient("http://test", "guest_device_one");
  await assert.rejects(api.request("/api/v1/rooms/join", { method: "POST", body: "{}" }), {
    code: "ROOM_NOT_FOUND",
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]["X-Guest-Id"], "guest_device_one");
  assert.equal("Authorization" in calls[0], false);
});

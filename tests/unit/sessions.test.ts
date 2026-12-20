import { it, expect } from "vitest";
// @ts-expect-error node module
import { createSessions } from "../../server/sessions.mjs";
it("room credentials cannot access other rooms; limits and duplicate votes are enforced", () => {
  const rooms = createSessions(),
    a = rooms.create("A"),
    b = rooms.create("B");
  expect(() => rooms.access(a.id, b.secret)).toThrow();
  for (let i = 0; i < 3; i++)
    rooms.add(a.id, a.secret, "guest", { id: String(i) });
  expect(() => rooms.add(a.id, a.secret, "guest", { id: "4" })).toThrow();
  const request = rooms.access(a.id, a.secret).queue[0];
  expect(rooms.vote(a.id, a.secret, "guest", request.id).queue[0].votes).toBe(
    1,
  );
  expect(rooms.vote(a.id, a.secret, "guest", request.id).queue[0].votes).toBe(
    0,
  );
  rooms.host(a.id, "voting", false);
  expect(() => rooms.vote(a.id, a.secret, "guest", request.id)).toThrow();
  rooms.host(a.id, "close");
  expect(() => rooms.access(a.id, a.secret)).toThrow();
});
it("expired rooms and expired transfers cannot be reused", () => {
  let now = 0;
  const rooms = createSessions(() => now),
    r = rooms.create("room");
  rooms.offer(r.id, { queue: [], index: 0, position: 0 });
  now += 300001;
  expect(rooms.take(r.id)).toBeNull();
  now += 8 * 3600000;
  expect(() => rooms.access(r.id, r.secret)).toThrow();
});
it("transfer is consumed exactly once", () => {
  const rooms = createSessions(),
    r = rooms.create("room");
  rooms.offer(r.id, { queue: [{ id: "track" }], index: 0, position: 27 });
  expect(rooms.take(r.id).position).toBe(27);
  expect(rooms.take(r.id)).toBeNull();
});
it("rooms enforce ten active members, expire heartbeats and keep private rooms out of discovery", () => {
  let time = 0;
  const rooms = createSessions(() => time),
    room = rooms.create("room");
  expect(rooms.list()).toEqual([]);
  expect(() => rooms.joinPublic(room.id)).toThrow();
  rooms.host(room.id, "public", true);
  expect(rooms.list()[0].id).toBe(room.id);
  for (let i = 0; i < 10; i++)
    rooms.heartbeat(room.id, room.secret, `guest-${i}`, `Name ${i}`, "key");
  expect(() => rooms.heartbeat(room.id, room.secret, "eleventh")).toThrow();
  expect(
    rooms.heartbeat(room.id, room.secret, "guest-0").participants[0].publicKey,
  ).toBe("key");
  time = 31000;
  expect(
    rooms.heartbeat(room.id, room.secret, "eleventh").participants,
  ).toHaveLength(1);
});
it("only room members can post ciphertext; playback has a server timestamp", () => {
  let time = 1000;
  const rooms = createSessions(() => time),
    room = rooms.create("room");
  const message = { iv: "iv", ciphertext: "encrypted" };
  expect(() =>
    rooms.message(room.id, room.secret, "outsider", message),
  ).toThrow();
  rooms.heartbeat(room.id, room.secret, "member");
  expect(
    rooms.message(room.id, room.secret, "member", message).messages[0]
      .ciphertext,
  ).toBe("encrypted");
  expect(() =>
    rooms.message(room.id, room.secret, "member", message),
  ).toThrow();
  time += 600;
  const playback = rooms.playback(room.id, {
    track: { id: "t" },
    playing: true,
    position: 12,
    duration: 60,
  }).playback;
  expect(playback.at).toBe(1600);
  expect(playback.position).toBe(12);
});

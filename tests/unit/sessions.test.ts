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

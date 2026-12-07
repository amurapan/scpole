import { randomBytes, randomUUID } from "node:crypto";
/** Ephemeral LAN rooms. Guest credentials grant queue requests only, never library access. */
export function createSessions(now = Date.now) {
  const rooms = new Map();
  const prune = () => {
    for (const [id, r] of rooms) if (r.expires < now()) rooms.delete(id);
  };
  const get = (id) => {
    prune();
    const room = rooms.get(id);
    if (!room) throw Error("Комната закрыта или истекла");
    return room;
  };
  const publicRoom = (r) => ({
    id: r.id,
    name: r.name,
    expires: r.expires,
    limit: r.limit,
    voting: r.voting,
    queue: r.queue.map(({ votes, ...i }) => ({ ...i, votes: votes.size })),
    revision: r.revision,
  });
  return {
    create(name) {
      prune();
      if (rooms.size >= 20) throw Error("Слишком много комнат");
      const room = {
        id: randomBytes(9).toString("base64url"),
        secret: randomBytes(24).toString("base64url"),
        name: name.slice(0, 80),
        expires: now() + 8 * 3600000,
        limit: 3,
        voting: true,
        queue: [],
        revision: 0,
        handoff: null,
      };
      rooms.set(room.id, room);
      return { ...publicRoom(room), secret: room.secret };
    },
    access(id, secret) {
      const r = get(id);
      if (secret !== r.secret) throw Error("Неверный код комнаты");
      return publicRoom(r);
    },
    add(id, secret, guest, track) {
      const r = get(id);
      if (secret !== r.secret) throw Error("Неверный код комнаты");
      if (
        r.queue.length >= 100 ||
        r.queue.filter((t) => t.guest === guest).length >= r.limit
      )
        throw Error("Лимит заявок достигнут");
      if (r.queue.some((t) => t.track.id === track.id))
        throw Error("Трек уже в очереди");
      r.queue.push({ id: randomUUID(), guest, track, votes: new Set() });
      r.revision++;
      return publicRoom(r);
    },
    vote(id, secret, guest, item) {
      const r = get(id);
      if (secret !== r.secret || !r.voting)
        throw Error("Голосование недоступно");
      const t = r.queue.find((t) => t.id === item);
      if (!t) throw Error("Заявка не найдена");
      if (t.votes.has(guest)) t.votes.delete(guest);
      else t.votes.add(guest);
      r.revision++;
      return publicRoom(r);
    },
    host(id, action, value) {
      const r = get(id);
      if (action === "close") {
        rooms.delete(id);
        return { closed: true };
      }
      if (action === "remove") r.queue = r.queue.filter((t) => t.id !== value);
      if (action === "limit")
        r.limit = Math.max(1, Math.min(10, Number(value) || 3));
      if (action === "voting") r.voting = !!value;
      r.revision++;
      return publicRoom(r);
    },
    offer(id, payload) {
      const r = get(id);
      r.handoff = { id: randomUUID(), at: now(), ...payload };
      return { id: r.handoff.id };
    },
    take(id) {
      const r = get(id),
        offer = r.handoff;
      r.handoff = null;
      return offer && now() - offer.at < 300000 ? offer : null;
    },
  };
}

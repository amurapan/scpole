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
    public: r.public,
    serverTime: now(),
    playback: r.playback,
    participants: [...r.participants.values()]
      .filter((p) => now() - p.seen < 30000)
      .map(({ seen, ...p }) => p),
    messages: r.messages.slice(-100),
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
        public: false,
        playback: null,
        participants: new Map(),
        messages: [],
      };
      rooms.set(room.id, room);
      return { ...publicRoom(room), secret: room.secret };
    },
    list() {
      prune();
      return [...rooms.values()]
        .filter((r) => r.public)
        .map((r) => ({
          id: r.id,
          name: r.name,
          count: [...r.participants.values()].filter(
            (p) => now() - p.seen < 30000,
          ).length,
        }));
    },
    joinPublic(id) {
      const r = get(id);
      if (!r.public) throw Error("Комната приватная");
      return { ...publicRoom(r), secret: r.secret };
    },
    heartbeat(id, secret, guest, name, publicKey) {
      const r = get(id);
      if (secret !== r.secret) throw Error("Неверный код комнаты");
      for (const [key, p] of r.participants)
        if (now() - p.seen > 30000) r.participants.delete(key);
      if (!r.participants.has(guest) && r.participants.size >= 10)
        throw Error("В комнате уже 10 участников");
      r.participants.set(guest, {
        id: guest,
        name: (name ?? r.participants.get(guest)?.name ?? "Слушатель").slice(
          0,
          40,
        ),
        publicKey: (
          publicKey ??
          r.participants.get(guest)?.publicKey ??
          ""
        ).slice(0, 1000),
        seen: now(),
      });
      return publicRoom(r);
    },
    message(id, secret, guest, message) {
      const r = get(id);
      if (secret !== r.secret || !r.participants.has(guest))
        throw Error("Войди в комнату");
      const previous = r.messages.findLast((m) => m.sender === guest);
      if (previous && now() - previous.at < 500)
        throw Error("Подожди перед следующим сообщением");
      const item = { id: randomUUID(), sender: guest, at: now(), ...message };
      r.messages.push(item);
      r.messages = r.messages.slice(-200);
      r.revision++;
      return publicRoom(r);
    },
    playback(id, value) {
      const r = get(id);
      r.playback = { ...value, at: now() };
      r.revision++;
      return publicRoom(r);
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
      if (action === "public") r.public = !!value;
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

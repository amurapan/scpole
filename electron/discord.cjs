const net = require("node:net");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
function packet(op, data) {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
class DiscordPresence {
  constructor() {
    this.socket = null;
    this.clientId = "";
    this.connecting = null;
    this.waiting = new Map();
    this.generation = 0;
  }
  disconnect() {
    this.generation++;
    this.socket?.destroy();
    this.socket = null;
    for (const item of this.waiting.values()) {
      clearTimeout(item.timer);
      item.reject(Error("Discord отключён"));
    }
    this.waiting.clear();
  }
  async connect(clientId) {
    if (this.socket && !this.socket.destroyed && this.clientId === clientId)
      return;
    if (this.connecting) return this.connecting;
    this.disconnect();
    this.clientId = clientId;
    const generation = this.generation;
    this.connecting = (async () => {
      const dirs = [
        ...new Set(
          [
            process.env.XDG_RUNTIME_DIR,
            process.env.TMPDIR,
            process.env.TMP,
            process.env.TEMP,
            "/tmp",
          ].filter(Boolean),
        ),
      ];
      const candidates =
        process.platform === "win32"
          ? Array.from(
              { length: 10 },
              (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`,
            )
          : dirs.flatMap((dir) =>
              Array.from({ length: 10 }, (_, i) =>
                path.join(dir, `discord-ipc-${i}`),
              ),
            );
      for (const candidate of candidates) {
        if (generation !== this.generation) throw Error("Подключение отменено");
        try {
          const socket = await new Promise((resolve, reject) => {
            const socket = net.createConnection(candidate);
            let pending = Buffer.alloc(0);
            let settled = false;
            const timer = setTimeout(
              () => fail(Error("Discord не ответил")),
              800,
            );
            const fail = (e) => {
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                socket.destroy();
                reject(e);
              }
            };
            socket.on("error", fail);
            socket.on("connect", () =>
              socket.write(packet(0, { v: 1, client_id: clientId })),
            );
            socket.on("data", (chunk) => {
              pending = Buffer.concat([pending, chunk]);
              if (pending.length > 1024 * 1024) {
                fail(Error("Некорректный ответ Discord"));
                socket.destroy();
                return;
              }
              while (pending.length >= 8) {
                const op = pending.readInt32LE(0),
                  length = pending.readInt32LE(4);
                if (length < 0 || length > 1024 * 1024) {
                  socket.destroy();
                  return;
                }
                if (pending.length < 8 + length) return;
                const data = pending.subarray(8, 8 + length);
                pending = pending.subarray(8 + length);
                let value;
                try {
                  value = JSON.parse(data.toString());
                } catch {
                  continue;
                }
                if (op === 3) {
                  socket.write(packet(4, value));
                  continue;
                }
                if (op === 2) {
                  fail(Error(value.message || "Discord закрыл соединение"));
                  socket.destroy();
                  return;
                }
                if (value.evt === "READY" && !settled) {
                  settled = true;
                  clearTimeout(timer);
                  resolve(socket);
                }
                const waiting = this.waiting.get(value.nonce);
                if (waiting) {
                  clearTimeout(waiting.timer);
                  this.waiting.delete(value.nonce);
                  value.evt === "ERROR"
                    ? waiting.reject(
                        Error(value.data?.message || "Discord RPC error"),
                      )
                    : waiting.resolve();
                }
              }
            });
            socket.on("close", () => {
              if (this.socket === socket) this.disconnect();
              fail(Error("Discord закрыт"));
            });
          });
          if (generation !== this.generation) {
            socket.destroy();
            throw Error("Подключение отменено");
          }
          this.socket = socket;
          return;
        } catch {}
      }
      throw Error(
        "Discord не найден. Запусти приложение Discord и проверь Application ID.",
      );
    })();
    try {
      await this.connecting;
    } finally {
      this.connecting = null;
    }
  }
  async update(input) {
    if (!input.enabled) {
      if (this.socket)
        try {
          await this.send(null);
        } catch {}
      this.disconnect();
      return { connected: false };
    }
    if (!/^\d{17,22}$/.test(input.clientId))
      throw Error("Неверный Application ID Discord");
    await this.connect(input.clientId);
    const t = input.track;
    if (!t || (!input.playing && input.hidePaused)) {
      await this.send(null);
      return { connected: true };
    }
    const text = (value) => String(value || "").slice(0, 128);
    const activity = {
      type: 2,
      details:
        input.mode === "activity"
          ? "Музыка в Поле"
          : text(input.mode === "artist" ? t.artist : t.title) || "Поле",
      state: input.mode === "track" ? text(input.lyric || t.artist) : "Поле",
    };
    if (input.playing && input.duration > 0)
      activity.timestamps = {
        start: Math.floor(Date.now() / 1000 - Math.max(0, input.position)),
        end: Math.floor(
          Date.now() / 1000 + Math.max(0, input.duration - input.position),
        ),
      };
    if (input.mode === "track" && /^https:\/\//.test(t.artwork || ""))
      activity.assets = {
        large_image: t.artwork.slice(0, 2048),
        large_text: text(t.title),
      };
    if (
      input.mode === "track" &&
      /^https:\/\/(www\.)?(youtube\.com|youtu\.be|soundcloud\.com)\//.test(
        t.url || "",
      )
    )
      activity.buttons = [{ label: "Слушать", url: t.url.slice(0, 2048) }];
    await this.send(activity);
    return { connected: true };
  }
  send(activity) {
    return new Promise((resolve, reject) => {
      const nonce = randomUUID(),
        timer = setTimeout(() => {
          this.waiting.delete(nonce);
          reject(Error("Discord не подтвердил статус"));
        }, 4000);
      this.waiting.set(nonce, { resolve, reject, timer });
      this.socket.write(
        packet(1, {
          cmd: "SET_ACTIVITY",
          args: { pid: process.pid, activity },
          nonce,
        }),
      );
    });
  }
}
module.exports = { DiscordPresence, packet };

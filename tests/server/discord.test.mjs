import { it, expect } from "vitest";
import { createRequire } from "node:module";
import net from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { DiscordPresence, packet } = createRequire(import.meta.url)(
  "../../electron/discord.cjs",
);
it("Discord IPC handshakes, publishes only the chosen privacy mode and clears on disable", async () => {
  if (process.platform === "win32") return;
  const directory = await mkdtemp(join(tmpdir(), "pole-discord-")),
    original = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = directory;
  const activities = [];
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    socket.on("data", (data) => {
      buffer = Buffer.concat([buffer, data]);
      while (buffer.length >= 8) {
        const size = buffer.readInt32LE(4),
          op = buffer.readInt32LE(0);
        if (buffer.length < size + 8) return;
        const body = JSON.parse(buffer.subarray(8, size + 8).toString());
        buffer = buffer.subarray(size + 8);
        if (op === 0) {
          const ready = packet(1, { evt: "READY" });
          socket.write(ready.subarray(0, 4));
          socket.write(ready.subarray(4));
        } else {
          activities.push(body.args.activity);
          socket.write(packet(1, { cmd: "SET_ACTIVITY", nonce: body.nonce }));
        }
      }
    });
  });
  await new Promise((resolve) =>
    server.listen(join(directory, "discord-ipc-0"), resolve),
  );
  const client = new DiscordPresence();
  try {
    const input = {
      enabled: true,
      clientId: "123456789012345678",
      playing: true,
      mode: "artist",
      track: {
        artist: "Artist",
        title: "Private title",
        artwork: "https://example.com/art.png",
        url: "https://soundcloud.com/a/b",
      },
      position: 10,
      duration: 100,
    };
    expect((await client.update(input)).connected).toBe(true);
    expect(activities[0].details).toBe("Artist");
    expect(JSON.stringify(activities[0])).not.toContain("Private title");
    expect(activities[0].assets).toBeUndefined();
    await client.update({ enabled: false });
    expect(activities.at(-1)).toBeNull();
  } finally {
    client.disconnect();
    await new Promise((resolve) => server.close(resolve));
    if (original === undefined) delete process.env.XDG_RUNTIME_DIR;
    else process.env.XDG_RUNTIME_DIR = original;
    await rm(directory, { recursive: true, force: true });
  }
});

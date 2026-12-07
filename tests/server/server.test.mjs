import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createApp } from "../../server/app.mjs";
import { canonicalUrl } from "../../server/provider.mjs";
const token = "test-token-with-more-than-24-characters";
let server, dir, base;
const bytes = Buffer.from("ID3test audio file payload");
const id = "local_" + createHash("sha256").update(bytes).digest("hex");
const local = {
  id,
  title: "Test",
  artist: "Artist",
  album: "",
  genre: "",
  source: "local",
  duration: 10,
  liked: false,
  addedAt: 1,
  updatedAt: 1,
  deleted: false,
};
const remote = {
  ...local,
  ...canonicalUrl("https://www.youtube.com/watch?v=jfKfPfyJRdk"),
  sourceUrl: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
};
const headers = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};
const providerApi = {
  stream: async () => ({ url: base + "/healthz", headers: {}, hls: false }),
  capabilities: async () => ({ providers: true, ffmpeg: true }),
  search: async () => [remote],
  resolve: async () => remote,
  prepare: async (track, directory) => {
    const path = join(directory, track.id + ".audio");
    await writeFile(path, bytes);
    return path;
  },
};
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "pole-test-"));
  const app = await createApp({
    directory: dir,
    token,
    providerApi,
    origins: ["https://music.example.com"],
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});
async function post(path, body, extra = {}) {
  return fetch(base + path, {
    method: "POST",
    headers: { ...headers, ...extra },
    body: JSON.stringify(body),
  });
}
async function upload(data = bytes, trackId = id) {
  return fetch(base + "/api/media/" + trackId, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
    },
    body: data,
  });
}
describe("server access and synchronization", () => {
  it("requires a token for all API data", async () => {
    expect((await fetch(base + "/api/library")).status).toBe(401);
    expect((await fetch(base + "/healthz")).status).toBe(200);
    expect((await fetch(base + "/api/health", { headers })).status).toBe(200);
  });
  it("does not grant CORS to an unknown website", async () => {
    const res = await fetch(base + "/api/library", {
      headers: { ...headers, Origin: "https://evil.example" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const good = await fetch(base + "/api/library", {
      headers: { ...headers, Origin: "https://music.example.com" },
    });
    expect(good.headers.get("access-control-allow-origin")).toBe(
      "https://music.example.com",
    );
  });
  it("uses optimistic revisions to prevent lost changes", async () => {
    const data = { version: 1, tracks: [local], playlists: [] };
    const first = await fetch(base + "/api/library", {
      method: "PUT",
      headers: { ...headers, "If-Match": "0" },
      body: JSON.stringify(data),
    });
    expect(first.status).toBe(200);
    const stale = await fetch(base + "/api/library", {
      method: "PUT",
      headers: { ...headers, "If-Match": "0" },
      body: JSON.stringify({ ...data, tracks: [] }),
    });
    expect(stale.status).toBe(409);
    const saved = await (
      await fetch(base + "/api/library", { headers })
    ).json();
    expect(saved.revision).toBe(1);
    expect(saved.library.tracks).toHaveLength(1);
  });
  it("validates the library schema before saving", async () => {
    const res = await fetch(base + "/api/library", {
      method: "PUT",
      headers: { ...headers, "If-Match": "0" },
      body: JSON.stringify({
        version: 1,
        tracks: [{ ...local, id: "../bad" }],
        playlists: [],
      }),
    });
    expect(res.status).toBe(400);
  });
});
describe("audio delivery", () => {
  it("uploads files with verified content hashes and supports seeking", async () => {
    expect((await upload()).status).toBe(200);
    const result = await (await post("/api/prepare", { track: local })).json();
    const response = await fetch(base + result.path, {
      headers: { Range: "bytes=3-6" },
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe(
      `bytes 3-6/${bytes.length}`,
    );
    expect(Buffer.from(await response.arrayBuffer())).toEqual(
      bytes.subarray(3, 7),
    );
    const suffix = await fetch(base + result.path, {
      headers: { Range: "bytes=-4" },
    });
    expect(Buffer.from(await suffix.arrayBuffer())).toEqual(bytes.subarray(-4));
    expect(
      (
        await fetch(base + result.path, {
          headers: { Range: "bytes=999-1000" },
        })
      ).status,
    ).toBe(416);
  });
  it("rejects altered uploads", async () => {
    expect((await upload(Buffer.from("wrong"))).status).toBe(400);
    expect((await post("/api/prepare", { track: local })).status).toBe(400);
  });
  it("rejects forged audio signatures", async () => {
    await upload();
    expect(
      (await fetch(base + `/media/${id}?expires=${Date.now() + 10000}&sig=bad`))
        .status,
    ).toBe(401);
  });
  it("prepares remote tracks and lazy native queue tickets", async () => {
    const result = await (
      await post("/api/tickets", { tracks: [remote] })
    ).json();
    const media = await fetch(base + result.paths[remote.id]);
    expect(media.status).toBe(200);
    expect(Buffer.from(await media.arrayBuffer())).toEqual(bytes);
  });
  it("rejects mismatched IDs and arbitrary URLs", async () => {
    expect(
      (await post("/api/prepare", { track: { ...remote, id: local.id } }))
        .status,
    ).toBe(400);
    expect(
      (await post("/api/resolve", { url: "https://127.0.0.1/secrets" })).status,
    ).toBe(400);
    expect(
      (
        await post("/api/tickets", {
          tracks: [{ ...remote, sourceUrl: "https://evil.example/audio" }],
        })
      ).status,
    ).toBe(400);
  });
});

it("streaming creates a signed ticket without preparing a complete file", async () => {
  const res = await post("/api/stream", { track: remote });
  expect(res.status).toBe(200);
  const { path } = await res.json();
  expect(path).toMatch(/^\/listen\//);
  const stream = await fetch(base + path);
  expect(stream.status).toBe(200);
  expect(await stream.json()).toEqual({ ok: true });
  expect(
    (await fetch(base + path.replace(/sig=[^&]+/, "sig=invalid"))).status,
  ).toBe(401);
  const { readdir } = await import("node:fs/promises");
  expect(await readdir(join(dir, "media"))).toEqual([]);
});

describe("rooms and personal playback transfer", () => {
  it("guest can search/request/vote but cannot read personal library or transfer queue", async () => {
    const room = await (await post("/api/rooms", { name: "Friends" })).json();
    const guest = { secret: room.secret, guest: "guest-12345678" };
    const call = (action, body = {}) =>
      post(
        `/api/rooms/${room.id}/guest/${action}`,
        { ...guest, ...body },
        { Authorization: "" },
      );
    const found = await call("search", { query: "music", source: "youtube" });
    expect(found.status).toBe(200);
    expect((await found.json()).tracks[0].id).toBe(remote.id);
    const added = await call("add", { track: remote });
    expect(added.status).toBe(200);
    const item = (await added.json()).queue[0];
    const voted = await call("vote", { item: item.id });
    expect((await voted.json()).queue[0].votes).toBe(1);
    expect(
      (
        await fetch(base + "/api/library", {
          headers: { Authorization: "Bearer " + room.secret },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await fetch(base + "/api/handoff", {
          headers: { Authorization: "Bearer " + room.secret },
        })
      ).status,
    ).toBe(401);
    expect((await call("add", { track: local })).status).toBe(400);
  });
  it("handoff validates the queue and remains until the receiver acknowledges it", async () => {
    const offer = { queue: [remote], index: 0, position: 27 };
    const sent = await fetch(base + "/api/handoff", {
      method: "PUT",
      headers,
      body: JSON.stringify(offer),
    });
    expect(sent.status).toBe(200);
    const { id } = await sent.json();
    const read = await (await fetch(base + "/api/handoff", { headers })).json();
    expect(read.offer.position).toBe(27);
    await fetch(base + "/api/handoff/wrong-id", { method: "DELETE", headers });
    expect(
      (await (await fetch(base + "/api/handoff", { headers })).json()).offer.id,
    ).toBe(id);
    await fetch(base + "/api/handoff/" + id, { method: "DELETE", headers });
    expect(
      (await (await fetch(base + "/api/handoff", { headers })).json()).offer,
    ).toBeNull();
    const bad = await fetch(base + "/api/handoff", {
      method: "PUT",
      headers,
      body: JSON.stringify({ ...offer, index: 3 }),
    });
    expect(bad.status).toBe(400);
  });
});

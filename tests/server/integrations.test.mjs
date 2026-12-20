import { it, expect } from "vitest";
import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installIntegrations,
  lastfmSignature,
} from "../../server/integrations.mjs";
import { yandexPlaylist, readYandex } from "../../server/yandex.mjs";
it("rejects arbitrary Yandex proxy URLs and extracts metadata only", async () => {
  expect(() =>
    yandexPlaylist("https://localhost/users/u/playlists/1"),
  ).toThrow();
  expect(() =>
    yandexPlaylist("https://music.yandex.ru.evil.com/users/u/playlists/1"),
  ).toThrow();
  expect(
    yandexPlaylist("https://music.yandex.kz/users/owner/playlists/42"),
  ).toBe("https://api.music.yandex.net/users/owner/playlists/42");
  const data = await readYandex(
    "https://music.yandex.ru/users/u/playlists/1",
    async () =>
      Response.json({
        result: {
          title: "My list",
          tracks: [
            {
              track: {
                title: "Song",
                artists: [{ name: "Artist" }],
                durationMs: 60000,
              },
            },
          ],
        },
      }),
  );
  expect(data.tracks[0]).toEqual({
    title: "Song",
    artist: "Artist",
    duration: 60,
  });
});
it("Last.fm signatures are order-independent and exclude JSON formatting", () => {
  expect(lastfmSignature({ b: "2", a: "1" }, "s")).toBe(
    lastfmSignature({ a: "1", format: "json", b: "2" }, "s"),
  );
  expect(lastfmSignature({ b: "2", a: "1" }, "s")).not.toBe(
    lastfmSignature({ b: "2", a: "1" }, "wrong"),
  );
});
it("integration tokens are redacted, OAuth finishes, duplicate submissions are deduplicated", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pole-integrations-")),
    requests = [];
  const app = express();
  app.use(express.json());
  await installIntegrations(app, directory, async (url, options = {}) => {
    requests.push({ url, options });
    if (url.includes("validate-token")) return Response.json({ valid: true });
    if (url.includes("submit-listens")) return Response.json({ status: "ok" });
    const method = options.body.get("method");
    return Response.json(
      method === "auth.getToken"
        ? { token: "temporary" }
        : method === "auth.getSession"
          ? { session: { key: "session-secret", name: "listener" } }
          : { scrobbles: { "@attr": { accepted: 1, ignored: 0 } } },
    );
  });
  app.use((e, _req, res, _next) => res.status(400).json({ error: e.message }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/integrations`;
  const send = (path, body, method = "POST") =>
    fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  try {
    await send(
      "",
      {
        listenbrainz: "private-token",
        apiKey: "app-key",
        secret: "private-secret",
      },
      "PUT",
    );
    const status = await (await fetch(base)).text();
    expect(status).not.toContain("private");
    expect((await (await send("/lastfm/start", {})).json()).url).toContain(
      "temporary",
    );
    expect((await (await send("/lastfm/complete", {})).json()).user).toBe(
      "listener",
    );
    const listen = {
      id: "unique",
      provider: "listenbrainz",
      title: "Song",
      artist: "Artist",
      album: "Album",
      duration: 60,
      timestamp: Math.floor(Date.now() / 1000),
    };
    expect((await send("/listen", listen)).status).toBe(200);
    expect((await send("/listen", listen)).status).toBe(200);
    expect(
      requests.filter((r) => r.url.includes("submit-listens")),
    ).toHaveLength(1);
    await send("", { disconnect: "listenbrainz" }, "PUT");
    expect((await send("/listen", { ...listen, id: "other" })).status).toBe(
      400,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});

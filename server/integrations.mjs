import { createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
export function lastfmSignature(params, secret) {
  return createHash("md5")
    .update(
      Object.keys(params)
        .filter((k) => k !== "format" && k !== "callback")
        .sort()
        .map((k) => k + params[k])
        .join("") + secret,
    )
    .digest("hex");
}
export async function installIntegrations(app, directory, fetcher = fetch) {
  const file = join(directory, "integrations.json");
  let config = {};
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  let pending = null;
  let writing = Promise.resolve();
  const persist = () => {
    const data = JSON.stringify(config);
    writing = writing
      .catch(() => {})
      .then(async () => {
        await writeFile(file + ".tmp", data, { mode: 0o600 });
        await rename(file + ".tmp", file);
      });
    return writing;
  };
  const status = () => ({
    listenbrainz: !!config.listenbrainz,
    lastfm: !!config.session,
    user: config.user || "",
    hasLastfmKey: !!config.apiKey,
  });
  const request = async (method, values = {}) => {
    if (!config.apiKey || !config.secret)
      throw Error("Укажи API key и shared secret Last.fm");
    const params = { method, api_key: config.apiKey, ...values };
    params.api_sig = lastfmSignature(params, config.secret);
    params.format = "json";
    const response = await fetcher("https://ws.audioscrobbler.com/2.0/", {
      method: "POST",
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok || data.error)
      throw Error(data.message || `Last.fm: ${response.status}`);
    return data;
  };
  app.get("/api/integrations", (_req, res) => res.json(status()));
  app.put("/api/integrations", async (req, res, next) => {
    try {
      const data = z
        .object({
          listenbrainz: z.string().max(200).optional(),
          apiKey: z.string().max(100).optional(),
          secret: z.string().max(100).optional(),
          disconnect: z.enum(["listenbrainz", "lastfm"]).optional(),
        })
        .parse(req.body);
      if (data.disconnect === "listenbrainz") delete config.listenbrainz;
      if (data.disconnect === "lastfm") {
        delete config.session;
        delete config.user;
        delete config.apiKey;
        delete config.secret;
        pending = null;
      }
      if (data.listenbrainz) {
        const r = await fetcher(
          "https://api.listenbrainz.org/1/validate-token",
          {
            headers: { Authorization: `Token ${data.listenbrainz}` },
            signal: AbortSignal.timeout(15000),
          },
        );
        const result = await r.json();
        if (!r.ok || !result.valid) throw Error("Неверный токен ListenBrainz");
        config.listenbrainz = data.listenbrainz;
      }
      if (data.apiKey && data.secret) {
        if (config.apiKey !== data.apiKey || config.secret !== data.secret) {
          delete config.session;
          delete config.user;
        }
        config.apiKey = data.apiKey;
        config.secret = data.secret;
      }
      await persist();
      res.json(status());
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/integrations/lastfm/start", async (_req, res, next) => {
    try {
      const data = await request("auth.getToken");
      pending = { token: data.token, at: Date.now() };
      res.json({
        url: `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(config.apiKey)}&token=${encodeURIComponent(data.token)}`,
      });
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/integrations/lastfm/complete", async (_req, res, next) => {
    try {
      if (!pending || Date.now() - pending.at > 3600000)
        throw Error("Начни подключение Last.fm заново");
      const data = await request("auth.getSession", { token: pending.token });
      config.session = data.session.key;
      config.user = data.session.name;
      pending = null;
      await persist();
      res.json(status());
    } catch (e) {
      next(e);
    }
  });
  const listen = z.object({
    id: z.string().max(160),
    provider: z.enum(["listenbrainz", "lastfm"]),
    title: z.string().min(1).max(500),
    artist: z.string().min(1).max(500),
    album: z.string().max(500),
    duration: z.number().finite().min(0).max(86400),
    timestamp: z.number().int().min(0),
    now: z.boolean().optional(),
  });
  const sent = new Map();
  app.post("/api/integrations/listen", async (req, res, next) => {
    try {
      const v = listen.parse(req.body),
        key = `${v.provider}:${v.id}`;
      if (!v.now && sent.has(key)) return res.json({ ok: true });
      if (v.provider === "listenbrainz") {
        if (!config.listenbrainz) throw Error("ListenBrainz не подключён");
        const response = await fetcher(
          "https://api.listenbrainz.org/1/submit-listens",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Token ${config.listenbrainz}`,
            },
            body: JSON.stringify({
              listen_type: v.now ? "playing_now" : "single",
              payload: [
                {
                  ...(!v.now ? { listened_at: v.timestamp } : {}),
                  track_metadata: {
                    artist_name: v.artist,
                    track_name: v.title,
                    release_name: v.album,
                    additional_info: {
                      media_player: "Pole",
                      submission_client: "Pole",
                      duration_ms: Math.round(v.duration * 1000),
                    },
                  },
                },
              ],
            }),
            signal: AbortSignal.timeout(15000),
          },
        );
        if (!response.ok) throw Error(`ListenBrainz: ${response.status}`);
      } else {
        if (!config.session) throw Error("Last.fm не подключён");
        const result = await request(
          v.now ? "track.updateNowPlaying" : "track.scrobble",
          {
            sk: config.session,
            artist: v.artist,
            track: v.title,
            album: v.album,
            duration: String(Math.round(v.duration)),
            ...(!v.now ? { timestamp: String(v.timestamp) } : {}),
          },
        );
        if (result.scrobbles?.["@attr"]?.ignored > 0)
          throw Error("Last.fm не принял прослушивание");
      }
      if (!v.now) {
        sent.set(key, Date.now());
        if (sent.size > 5000) sent.delete(sent.keys().next().value);
      }
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });
}

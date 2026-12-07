// Public search pages only. Audio resolution remains in the maintained extractor.
const agent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36";
export function initialData(html) {
  const marker =
    /(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*/g.exec(html);
  if (!marker) throw new Error("Search page changed");
  const start = marker.index + marker[0].length;
  let depth = 0,
    quoted = false,
    escape = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0)
      return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error("Incomplete search response");
}
const label = (value) =>
  value?.simpleText || value?.runs?.map((r) => r.text).join("") || "";
export function youtubeEntries(data) {
  const entries = [],
    seen = new Set();
  function walk(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 70 || entries.length >= 12)
      return;
    const v = node.videoRenderer;
    if (v && /^[\w-]{11}$/.test(v.videoId) && !seen.has(v.videoId)) {
      seen.add(v.videoId);
      entries.push({
        id: v.videoId,
        title: label(v.title),
        uploader: label(v.ownerText || v.longBylineText),
        duration: label(v.lengthText)
          .split(":")
          .reduce((n, s) => n * 60 + (Number(s) || 0), 0),
        thumbnails: v.thumbnail?.thumbnails,
      });
    }
    for (const value of Object.values(node)) walk(value, depth + 1);
  }
  walk(data.contents);
  if (!entries.length)
    throw new Error("No public results; use extractor fallback");
  return entries;
}
let clientId,
  clientAt = 0;
async function getText(url, signal) {
  const response = await fetch(url, {
    signal,
    headers: { "User-Agent": agent, "Accept-Language": "en-US,en;q=0.9" },
  });
  if (!response.ok) throw new Error(`Search HTTP ${response.status}`);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 5 * 1024 * 1024) throw new Error("Search response too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function publicSearch(query, source) {
  const signal = AbortSignal.timeout(10000);
  if (source === "youtube")
    return youtubeEntries(
      initialData(
        await getText(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%3D%3D`,
          signal,
        ),
      ),
    );
  if (source !== "soundcloud") throw new Error("Unsupported source");
  if (!clientId || Date.now() - clientAt > 86400000) {
    const html = await getText("https://soundcloud.com/", signal);
    const scripts = [
      ...html.matchAll(
        /<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"\s]+\.js)"/g,
      ),
    ]
      .map((m) => m[1])
      .reverse();
    clientId = undefined;
    for (const src of scripts.slice(0, 6)) {
      const js = await getText(src, signal);
      const match = /client_id\s*:\s*"([a-zA-Z0-9]{32})"/.exec(js);
      if (match) {
        clientId = match[1];
        clientAt = Date.now();
        break;
      }
    }
    if (!clientId) throw new Error("Public search unavailable");
  }
  try {
    const data = JSON.parse(
      await getText(
        `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${clientId}&limit=12&offset=0`,
        signal,
      ),
    );
    if (!Array.isArray(data.collection))
      throw new Error("Search response changed");
    return data.collection.map((v) => ({
      id: String(v.id),
      title: v.title,
      uploader: v.user?.username,
      webpage_url: v.permalink_url,
      thumbnail: v.artwork_url || v.user?.avatar_url,
      duration: (v.duration || 0) / 1000,
      genre: v.genre,
    }));
  } catch (error) {
    clientId = undefined;
    throw error;
  }
}

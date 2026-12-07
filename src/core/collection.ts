import type { Track, HistoryItem } from "./model";
export type SmartRule =
  "later" | "unplayed" | "recent" | "favorites" | "forgotten" | "month";
export const smartNames: Record<SmartRule, string> = {
  later: "Послушать позже",
  unplayed: "Ещё не слушал",
  recent: "Недавно сохранено",
  favorites: "Любимое",
  forgotten: "Давно не включал",
  month: "Часто за месяц",
};
const DAY = 86400000;
export function smartCollection(
  tracks: Track[],
  history: HistoryItem[],
  rule: SmartRule,
  now = Date.now(),
) {
  const counts = new Map<string, number>(),
    last = new Map<string, number>();
  for (const h of history) {
    if (h.playedAt > now) continue;
    last.set(h.trackId, Math.max(last.get(h.trackId) || 0, h.playedAt));
    if (h.playedAt >= now - 30 * DAY)
      counts.set(h.trackId, (counts.get(h.trackId) || 0) + 1);
  }
  return tracks
    .filter((t) => !t.deleted)
    .filter((t) =>
      rule === "later"
        ? t.listenLater
        : rule === "unplayed"
          ? !last.has(t.id)
          : rule === "favorites"
            ? t.liked
            : rule === "recent"
              ? t.addedAt >= now - 30 * DAY
              : rule === "forgotten"
                ? last.has(t.id) && last.get(t.id)! < now - 30 * DAY
                : counts.has(t.id),
    )
    .sort((a, b) =>
      rule === "month"
        ? (counts.get(b.id) || 0) - (counts.get(a.id) || 0)
        : rule === "forgotten"
          ? (last.get(a.id) || 0) - (last.get(b.id) || 0)
          : b.addedAt - a.addedAt,
    );
}
export function queryCollection(
  tracks: Track[],
  history: HistoryItem[],
  query: string,
  now = Date.now(),
) {
  const q = query.trim().toLocaleLowerCase();
  const rules: [RegExp, SmartRule][] = [
    [
      /позже|listen later|escuchar más tarde|écouter plus tard|später|ouvir mais tarde|ascolta dopo|後で|稍后|稍後|나중|बाद में|nanti|daha sonra|пізніше|لاحق/,
      "later",
    ],
    [
      /не слушал|unplayed|sin escuchar|non écout|ungehört|não ouvi|mai ascolt|未再生|未播放|아직|अनसुना|belum|dinlemedi|ще не слух|لم أستمع/,
      "unplayed",
    ],
    [
      /(?:^|\s)давно|forgotten|olvidad|oublié|vergessen|esquecid|dimenticat|忘れ|遗忘|잊|भूल|terlupakan|unutul|забут|منسي/,
      "forgotten",
    ],
    [
      /часто|frequent|häufig|souvent|よく|经常|자주|अक्सर|sering|sık|غالب/,
      "month",
    ],
    [
      /недавно|recent|reciente|récemment|récent|kürzlich|neulich|最近|최근|हाल|baru|son kaydedilen|нещодавно|مؤخر/,
      "recent",
    ],
    [
      /любим|favorite|favorit|préfér|liebling|お気に入り|收藏|좋아|पसंदीदा|favori|улюблен|مفضل/,
      "favorites",
    ],
  ];
  const rule = rules.find(([re]) => re.test(q))?.[1];
  let result = rule
    ? smartCollection(tracks, history, rule, now)
    : tracks.filter((t) => !t.deleted);
  if (/soundcloud/.test(q))
    result = result.filter((t) => t.source === "soundcloud");
  if (/youtube/.test(q)) result = result.filter((t) => t.source === "youtube");
  if (/летом|summer/.test(q)) {
    const ids = new Set(
      history
        .filter((h) => [5, 6, 7].includes(new Date(h.playedAt).getMonth()))
        .map((h) => h.trackId),
    );
    result = result.filter((t) => ids.has(t.id));
  }
  if (rule || /летом|summer/.test(q)) return result;
  return result.filter((t) =>
    [t.title, t.artist, t.album, t.genre, ...(t.tags || []), t.note || ""]
      .join(" ")
      .toLocaleLowerCase()
      .includes(q),
  );
}
export function recordingVersion(title: string) {
  const flags = [
    "live",
    "remix",
    "acoustic",
    "instrumental",
    "cover",
    "slowed",
    "sped up",
    "remaster",
  ];
  return (
    flags.filter((f) => new RegExp(`\\b${f}\\b`, "i").test(title)).join(", ") ||
    "original"
  );
}
export function recordingKey(track: Track) {
  const normalize = (s: string) =>
    s
      .toLocaleLowerCase()
      .replace(/\b(official|audio|video|lyrics|hd|hq|topic)\b/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return `${normalize(track.artist)}|${normalize(track.title)}|${recordingVersion(track.title)}`;
}
/** Conservative grouping: never merge different versions or unknown durations. */
export function groupRecordings(tracks: Track[]) {
  const groups: Track[][] = [];
  const candidates = new Map<string, Track[][]>();
  for (const t of tracks) {
    const key = recordingKey(t);
    const matching = candidates.get(key) || [];
    const g = matching.find(
      (g) =>
        t.duration > 0 &&
        g[0].duration > 0 &&
        Math.abs(g[0].duration - t.duration) < 4,
    );
    if (g) g.push(t);
    else {
      const group = [t];
      groups.push(group);
      // Unknown durations intentionally stay separate and need no lookup.
      if (t.duration > 0) {
        matching.push(group);
        candidates.set(key, matching);
      }
    }
  }
  return groups;
}

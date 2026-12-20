/** Public playlist metadata only. Never accepts arbitrary network addresses. */
export function yandexPlaylist(input) {
  const url = new URL(input);
  if (
    url.protocol !== "https:" ||
    !/^music\.yandex\.(ru|com|kz|by)$/.test(url.hostname) ||
    url.username ||
    url.password
  )
    throw Error("Нужна ссылка Яндекс Музыки");
  const match = url.pathname.match(/^\/users\/([^/]+)\/playlists\/(\d+)\/?$/);
  if (!match)
    throw Error(
      "Поддерживается ссылка music.yandex.ru/users/имя/playlists/номер. Для других ссылок используй текстовый экспорт.",
    );
  return `https://api.music.yandex.net/users/${encodeURIComponent(decodeURIComponent(match[1]))}/playlists/${match[2]}`;
}
export async function readYandex(input, fetcher = fetch) {
  const response = await fetcher(yandexPlaylist(input), {
    headers: { "User-Agent": "Pole Music" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw Error(
      "Яндекс Музыка не открыла плейлист. Он должен быть публичным; можно использовать текстовый экспорт.",
    );
  const data = await response.json(),
    playlist = data.result;
  if (!playlist || !Array.isArray(playlist.tracks))
    throw Error("В ответе нет списка треков");
  if (playlist.tracks.length > 5000)
    throw Error("Раздели плейлист на части до 5000 треков");
  return {
    name: String(playlist.title || "Из Яндекс Музыки").slice(0, 100),
    tracks: playlist.tracks.flatMap((item) => {
      const t = item.track;
      if (!t?.title) return [];
      return [
        {
          title: String(t.title).slice(0, 500),
          artist: (t.artists || [])
            .map((a) => a.name)
            .join(", ")
            .slice(0, 500),
          duration: Math.max(0, Number(t.durationMs) || 0) / 1000,
        },
      ];
    }),
  };
}

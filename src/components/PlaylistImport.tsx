import { useEffect, useRef, useState } from "react";
import {
  Download,
  RefreshCw,
  ExternalLink,
  X,
  Check,
  FileJson,
  Undo2,
} from "lucide-react";
import { Modal, Spinner } from "./common";
import {
  fetchPlaylist,
  findRecording,
  parseSpotifyExport,
  saveImportedPlaylist,
  type PlaylistPreview,
} from "../core/playlist-import";
import type { Track } from "../core/model";
import { notify } from "../core/ui";
export function PlaylistImport({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (id: string) => void;
}) {
  const [visibleCount, setVisibleCount] = useState(100);
  const [url, setUrl] = useState(""),
    [preview, setPreview] = useState<PlaylistPreview | null>(null),
    [choices, setChoices] = useState<PlaylistPreview[]>([]);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [auto, setAuto] = useState(false),
    [source, setSource] = useState<"youtube" | "soundcloud">("youtube");
  const originals = useRef(new Map<string, Track>());
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
    };
  }, []);
  async function work(fn: (signal: AbortSignal) => Promise<void>) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError("");
    try {
      await fn(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted && mounted.current)
        setError(e instanceof Error ? e.message : "Не удалось импортировать");
    } finally {
      if (mounted.current) setBusy("");
    }
  }
  return (
    <Modal
      title="Импорт плейлиста"
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      wide
    >
      <p className="subtle">
        Перенеси свою коллекцию из YouTube, SoundCloud или Spotify. Плейлист
        появится в медиатеке Поля.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void work(async (signal) => {
            setBusy("Читаем плейлист…");
            setPreview(await fetchPlaylist(url, signal, setBusy));
            setChoices([]);
          });
        }}
      >
        <label className="field">
          Ссылка на плейлист
          <input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=…"
            disabled={!!busy}
          />
        </label>
        <div className="button-row">
          <button className="primary-button" disabled={!!busy}>
            <Download size={18} />
            Показать треки
          </button>
          <label className="secondary-button file-button">
            <FileJson size={18} />
            Spotify JSON
            <input
              type="file"
              accept="application/json,.json"
              hidden
              disabled={!!busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  void work(async () => {
                    if (file.size > 20 * 1024 * 1024)
                      throw Error("Выбери JSON до 20 МБ");
                    setBusy("Читаем файл…");
                    const lists = await parseSpotifyExport(
                      JSON.parse(await file.text()),
                    );
                    setChoices(lists);
                    setPreview(lists[0] || null);
                  });
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </form>
      <details className="help-details">
        <summary>Как перенести Spotify</summary>
        <p>
          Можно открыть публичную ссылку или выбрать playlists.json из выгрузки
          «Данные аккаунта» Spotify. Файл содержит полный список; публичная
          страница может показывать лишь часть. Аудио Spotify не копируется. По
          желанию найди записи на YouTube/SoundCloud и проверь предложенные
          замены перед импортом.
        </p>
        <a
          href="https://www.spotify.com/account/privacy/"
          target="_blank"
          rel="noreferrer"
        >
          Получить свои данные Spotify <ExternalLink size={14} />
        </a>
      </details>
      {choices.length > 1 && (
        <label className="field">
          Плейлист из файла
          <select
            disabled={!!busy}
            onChange={(e) => setPreview(choices[Number(e.target.value)])}
          >
            {choices.map((p, i) => (
              <option value={i} key={i}>
                {p.name} · {p.tracks.length}
              </option>
            ))}
          </select>
        </label>
      )}
      {busy && (
        <div className="import-progress" role="status">
          <Spinner label={busy} />
          <button
            className="text-button"
            onClick={() => abort.current?.abort()}
          >
            Отменить
          </button>
        </div>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {preview && (
        <section className="import-preview">
          <div className="section-heading">
            <div>
              <h3>{preview.name}</h3>
              <p>
                {preview.tracks.length} треков · {preview.skipped} недоступных
                записей пропущено
              </p>
            </div>
          </div>
          {preview.limited && (
            <p className="notice">
              Spotify показал доступную часть публичного плейлиста. Для
              гарантированно полного переноса выбери playlists.json.
            </p>
          )}
          {preview.source === "spotify" && (
            <div className="spotify-matching">
              <p>
                У {preview.tracks.filter((t) => t.source === "spotify").length}{" "}
                записей пока нет найденной версии в Поле. Они останутся в списке
                со ссылкой на Spotify.
              </p>
              <label className="field">
                Где искать записи
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as typeof source)}
                  disabled={!!busy}
                >
                  <option value="youtube">YouTube</option>
                  <option value="soundcloud">SoundCloud</option>
                </select>
              </label>
              <button
                className="secondary-button"
                disabled={
                  !!busy || !preview.tracks.some((t) => t.source === "spotify")
                }
                onClick={() =>
                  void work(async (signal) => {
                    const tracks = [...preview.tracks];
                    const ids = tracks
                      .map((t, i) => (t.source === "spotify" ? i : -1))
                      .filter((i) => i >= 0);
                    const total = ids.length;
                    let done = 0,
                      failed = 0;
                    const worker = async () => {
                      while (ids.length && !signal.aborted) {
                        const i = ids.shift()!;
                        setBusy(`Ищем записи: ${++done} из ${total}`);
                        try {
                          const found = await findRecording(
                            tracks[i],
                            source,
                            signal,
                          );
                          if (found) {
                            originals.current.set(
                              tracks[i].sourceUrl!,
                              tracks[i],
                            );
                            tracks[i] = found;
                          }
                        } catch (e) {
                          if (signal.aborted) break;
                          failed++;
                        }
                        if (mounted.current)
                          setPreview({ ...preview, tracks: [...tracks] });
                      }
                    };
                    await Promise.all([worker(), worker()]);
                    if (failed && !signal.aborted)
                      setError(
                        `Не удалось проверить ${failed} записей. Оригиналы сохранены, можно повторить поиск.`,
                      );
                  })
                }
              >
                <RefreshCw size={16} />
                Найти доступные записи
              </button>
            </div>
          )}
          <ol className="import-tracks">
            {preview.tracks.slice(0, visibleCount).map((t, i) => (
              <li key={`${t.id}-${i}`}>
                <span>
                  <strong>{t.title}</strong>
                  <small>{t.artist}</small>
                </span>
                <span className="badge">
                  {t.source === "spotify"
                    ? "Нет найденной записи"
                    : t.source === "youtube"
                      ? "YouTube"
                      : "SoundCloud"}
                </span>
                {t.originalUrl && (
                  <button
                    className="icon-button"
                    disabled={!!busy}
                    aria-label={`Отклонить замену: ${t.title}`}
                    onClick={() => {
                      const original = originals.current.get(t.originalUrl!);
                      if (original)
                        setPreview({
                          ...preview,
                          tracks: preview.tracks.map((track, n) =>
                            n === i ? original : track,
                          ),
                        });
                    }}
                  >
                    <Undo2 size={16} />
                  </button>
                )}
                {t.originalUrl && (
                  <a
                    aria-label={`Оригинал Spotify: ${t.title}`}
                    href={t.originalUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={16} />
                  </a>
                )}
                {t.source === "spotify" && t.sourceUrl && (
                  <a href={t.sourceUrl} target="_blank" rel="noreferrer">
                    Spotify ↗
                  </a>
                )}
                <button
                  className="icon-button"
                  aria-label={`Исключить: ${t.title}`}
                  disabled={!!busy}
                  onClick={() =>
                    setPreview({
                      ...preview,
                      tracks: preview.tracks.filter((_, n) => n !== i),
                    })
                  }
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ol>
          {preview.tracks.length > visibleCount && (
            <p className="subtle">
              <button
                className="text-button"
                onClick={() => setVisibleCount((n) => n + 100)}
              >
                Показать ещё 100
              </button>{" "}
              · Будут импортированы все {preview.tracks.length} записей.
            </p>
          )}
          {preview.url && (
            <label className="check-label">
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => setAuto(e.target.checked)}
                disabled={!!busy}
              />
              Проверять новые треки автоматически
            </label>
          )}
          <p className="subtle">
            Обновление добавляет новые записи, сохраняя твои изменения и треки.
            Автоматическая проверка — раз в 6 часов, когда приложение открыто.
          </p>
          <button
            className="primary-button full-width"
            disabled={!!busy || !preview.tracks.length}
            onClick={() =>
              void work(async () => {
                setBusy("Сохраняем…");
                const id = await saveImportedPlaylist(preview, auto);
                notify("Плейлист импортирован");
                onImported(id);
              })
            }
          >
            <Check size={18} />
            Импортировать {preview.tracks.length} треков
          </button>
        </section>
      )}
    </Modal>
  );
}

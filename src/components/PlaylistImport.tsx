import { PlaylistTransfer } from "./PlaylistTransfer";
import { tr } from "../core/i18n";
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
        setError(
          e instanceof Error ? e.message : tr("Не удалось импортировать"),
        );
    } finally {
      if (mounted.current) setBusy("");
    }
  }
  return (
    <Modal
      title={tr("Импорт плейлиста")}
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      wide
    >
      <p className="subtle">
        {tr(
          "Перенеси свою коллекцию из YouTube, SoundCloud или Spotify. Плейлист появится в медиатеке Поля.",
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void work(async (signal) => {
            setBusy(tr("Читаем плейлист\u2026"));
            setPreview(await fetchPlaylist(url, signal, setBusy));
            setChoices([]);
          });
        }}
      >
        <label className="field">
          {tr("Ссылка на плейлист")}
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
            {tr("Показать треки")}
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
                      throw Error(tr("Выбери JSON до 20 МБ"));
                    setBusy(tr("Читаем файл\u2026"));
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
      <PlaylistTransfer onImported={onImported} />
      <details className="help-details">
        <summary>{tr("Как перенести Spotify")}</summary>
        <p>
          {tr(
            "Можно открыть публичную ссылку или выбрать playlists.json из выгрузки \u00ABДанные аккаунта\u00BB Spotify. Файл содержит полный список; публичная страница может показывать лишь часть. Аудио Spotify не копируется. По желанию найди записи на YouTube/SoundCloud и проверь предложенные замены перед импортом.",
          )}
        </p>
        <a
          href="https://www.spotify.com/account/privacy/"
          target="_blank"
          rel="noreferrer"
        >
          {tr("Получить свои данные Spotify ")}
          <ExternalLink size={14} />
        </a>
      </details>
      {choices.length > 1 && (
        <label className="field">
          {tr("Плейлист из файла")}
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
            {tr("Отменить")}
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
                {preview.tracks.length}
                {tr(" треков \u00B7 ")}
                {preview.skipped}
                {tr(" недоступных записей пропущено")}
              </p>
            </div>
          </div>
          {preview.limited && (
            <p className="notice">
              {tr(
                "Spotify показал доступную часть публичного плейлиста. Для гарантированно полного переноса выбери playlists.json.",
              )}
            </p>
          )}
          {preview.source === "spotify" && (
            <div className="spotify-matching">
              <p>
                {tr("У ")}
                {
                  preview.tracks.filter((t) => t.source === "spotify").length
                }{" "}
                {tr(
                  "записей пока нет найденной версии в Поле. Они останутся в списке со ссылкой на Spotify.",
                )}
              </p>
              <label className="field">
                {tr("Где искать записи")}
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
                        setBusy(
                          tr("Ищем записи: {0} из {1}", {
                            "0": ++done,
                            "1": total,
                          }),
                        );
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
                        tr(
                          "Не удалось проверить {0} записей. Оригиналы сохранены, можно повторить поиск.",
                          { "0": failed },
                        ),
                      );
                  })
                }
              >
                <RefreshCw size={16} />
                {tr("Найти доступные записи")}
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
                    ? tr("Нет найденной записи")
                    : t.source === "youtube"
                      ? "YouTube"
                      : "SoundCloud"}
                </span>
                {t.originalUrl && (
                  <button
                    className="icon-button"
                    disabled={!!busy}
                    aria-label={tr("Отклонить замену: {0}", { "0": t.title })}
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
                    aria-label={tr("Оригинал Spotify: {0}", { "0": t.title })}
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
                  aria-label={tr("Исключить: {0}", { "0": t.title })}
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
                {tr("Показать ещё 100")}
              </button>{" "}
              {tr("\u00B7 Будут импортированы все ")}
              {preview.tracks.length}
              {tr(" записей.")}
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
              {tr("Проверять новые треки автоматически")}
            </label>
          )}
          <p className="subtle">
            {tr(
              "Обновление добавляет новые записи, сохраняя твои изменения и треки. Автоматическая проверка \u2014 раз в 6 часов, когда приложение открыто.",
            )}
          </p>
          <button
            className="primary-button full-width"
            disabled={!!busy || !preview.tracks.length}
            onClick={() =>
              void work(async () => {
                setBusy(tr("Сохраняем\u2026"));
                const id = await saveImportedPlaylist(preview, auto);
                notify(tr("Плейлист импортирован"));
                onImported(id);
              })
            }
          >
            <Check size={18} />
            {tr("Импортировать ")}
            {preview.tracks.length}
            {tr(" треков")}
          </button>
        </section>
      )}
    </Modal>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../core/db";
import {
  activeLyric,
  parseLyrics,
  pickBestLyric,
  saveLyrics,
  searchLyrics,
  type LyricResult,
} from "../core/lyrics";
import { seek, usePlayer, togglePlay, isNative } from "../core/player";
import { formatTime, type Track } from "../core/model";
import { task } from "../core/ui";
import { Cover, Modal } from "./common";
import { SingAlong, LyricSpectrum } from "./SingAlong";
import { SkipBack, SkipForward, Play, Pause, LoaderCircle } from "lucide-react";
import { tr } from "../core/i18n";

export function Lyrics({
  track,
  onClose,
}: {
  track: Track;
  onClose: () => void;
}) {
  const stored = useLiveQuery(() => db.tracks.get(track.id), [track.id]);
  const [autoLyrics, setAutoLyrics] = useState<Track["lyrics"]>(undefined);
  const lyrics = stored?.lyrics || track.lyrics || autoLyrics;
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(lyrics?.text || "");
  const [results, setResults] = useState<LyricResult[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [words, setWords] = useState(true),
    [visual, setVisual] = useState(!isNative);
  const controller = useRef<AbortController | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const position = usePlayer((s) => s.position);
  const playing = usePlayer((s) => s.playing);
  const offsetSeconds = lyrics?.offset || 0;
  const length = usePlayer((s) => s.duration);
  const duration = length || track.duration || 1;
  const lines = useMemo(() => parseLyrics(lyrics?.text || ""), [lyrics?.text]);
  const timed = (lines.at(-1)?.time ?? -1) >= 0;
  const current = activeLyric(lines, position + offsetSeconds);
  const PlayIcon = playing ? Pause : Play;
  const move = (dir: number) => {
    const index = Math.max(0, Math.min(lines.length - 1, current + dir));
    const line = lines[index];
    if (line && line.time >= 0) seek(Math.max(0, line.time - offsetSeconds));
  };
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (track.lyrics?.text) return;
    let active = true;
    const c = new AbortController();
    controller.current?.abort();
    controller.current = c;
    void (async () => {
      const saved = await db.tracks.get(track.id);
      if (!active || c.signal.aborted || saved?.lyrics?.text || editingRef.current)
        return;
      setBusy(true);
      setError("");
      try {
        const found = await searchLyrics(track, c.signal);
        if (!active || c.signal.aborted || editingRef.current) return;
        const best = pickBestLyric(found);
        const text =
          best?.syncedLyrics ||
          best?.plainLyrics ||
          (best?.instrumental ? "♪" : "");
        if (text) {
          setAutoLyrics({ text, offset: 0, source: "LRCLIB" });
          await saveLyrics(track, text, 0, "LRCLIB");
          setResults([]);
        } else {
          setResults(found);
          setError(tr("Текст не найден. Можно вставить свой."));
        }
      } catch (e) {
        if (active && !c.signal.aborted) setError((e as Error).message);
      } finally {
        if (active && !c.signal.aborted) setBusy(false);
      }
    })();
    return () => {
      active = false;
      c.abort();
    };
  }, [track.id]);
  // The player stores a clock correction. The controls show how much later the lyrics appear.
  const offset = (amount: number) => {
    if (timed && lyrics)
      task(() =>
        saveLyrics(track, lyrics.text, offsetSeconds - amount, lyrics.source),
      );
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input,textarea")) return;
      if (e.key === ",") offset(-0.25);
      if (e.key === ".") offset(0.25);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [lyrics]);
  async function find() {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError("");
    try {
      const found = await searchLyrics(track, c.signal);
      setResults(found);
      if (!found.length) setError(tr("Текст не найден. Можно вставить свой."));
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error).message);
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  return (
    <Modal title={tr("Текст песни")} onClose={onClose} wide>
      {!lines.length || editing ? (
        <div className="lyrics-heading">
          <h3>{track.title}</h3>
          <p>{track.artist}</p>
        </div>
      ) : (
        <>
          <div className="sing-surface">
            <div className="sing-haze" aria-hidden="true">
              <Cover track={track} size={600} />
            </div>
            <div className="sing-info">
              <Cover track={track} size={520} />
              <div>
                <h3>{track.title}</h3>
                <p>{track.artist}</p>
                <input
                  type="range"
                  aria-label={tr("Позиция воспроизведения")}
                  style={{
                    backgroundSize: "100% 3px",
                    backgroundImage: `linear-gradient(to right,#fff ${(100 * position) / duration}%,#fff4 0%)`,
                  }}
                  min="0"
                  max={duration}
                  step=".05"
                  value={Math.min(position, duration)}
                  onChange={(e) => seek(+e.target.value)}
                />
                <div className="sing-clock">
                  <span>{formatTime(position)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>
              <div className="sing-tools">
                <button
                  aria-label={tr("Предыдущая строка")}
                  disabled={current <= 0}
                  onClick={() => move(-1)}
                >
                  <SkipBack size={19} fill="currentColor" />
                </button>
                <button
                  className="sing-play"
                  aria-label={tr(playing ? "Пауза" : "Воспроизвести")}
                  onClick={() => void togglePlay()}
                >
                  <PlayIcon size={21} fill="currentColor" />
                </button>
                <button
                  aria-label={tr("Следующая строка")}
                  disabled={!timed || current >= lines.length - 1}
                  onClick={() => move(1)}
                >
                  <SkipForward size={19} fill="currentColor" />
                </button>
              </div>
            </div>
            <div className="sing-copy">
              <SingAlong
                lines={lines}
                position={position}
                playing={playing}
                offset={offsetSeconds}
                duration={duration}
                words={words}
                seekTo={seek}
              />
              {visual && <LyricSpectrum playing={playing} />}
            </div>
          </div>
          {lyrics && (timed || !isNative) && (
            <div className="lyric-options">
              {timed && (
                <label>
                  <input
                    type="checkbox"
                    checked={words}
                    onChange={(e) => setWords(e.target.checked)}
                  />
                  {tr("По словам")}
                </label>
              )}
              {!isNative && (
                <label>
                  <input
                    type="checkbox"
                    checked={visual}
                    onChange={(e) => setVisual(e.target.checked)}
                  />
                  {tr("Визуализатор")}
                </label>
              )}
              {timed && (
                <div className="sing-offset">
                  <button
                    aria-label={tr("Текст раньше")}
                    onClick={() => offset(-0.25)}
                  >
                    −
                  </button>
                  <output>{(-offsetSeconds).toFixed(2)} s</output>
                  <button
                    aria-label={tr("Текст позже")}
                    onClick={() => offset(0.25)}
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      <div className="button-row">
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => void find()}
        >
          {busy ? tr("Ищем…") : tr("Найти на LRCLIB")}
        </button>
        <button
          className="secondary-button"
          onClick={() => {
            controller.current?.abort();
            setBusy(false);
            setDraft(lyrics?.text || "");
            setEditing(!editing);
          }}
        >
          {tr("Вставить свой текст")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {results.length > 0 && (
        <div className="lyrics-results">
          {results.map((r) => (
            <button
              key={r.id}
              onClick={() =>
                task(async () => {
                  const text =
                    r.syncedLyrics ||
                    r.plainLyrics ||
                    (r.instrumental ? "♪" : "");
                  setAutoLyrics({ text, offset: 0, source: "LRCLIB" });
                  await saveLyrics(track, text, 0, "LRCLIB");
                  setResults([]);
                  setEditing(false);
                })
              }
            >
              <strong>{r.trackName}</strong>
              <span>
                {r.artistName} · {Math.round(r.duration)} s ·{" "}
                {r.syncedLyrics ? "LRC" : tr("Текст")}
              </span>
            </button>
          ))}
        </div>
      )}
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            task(async () => {
              setAutoLyrics(undefined);
              await saveLyrics(track, draft);
              setEditing(false);
            });
          }}
        >
          <label className="field">
            {tr("Текст или LRC")}
            <textarea
              maxLength={100000}
              rows={12}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="[00:12.00] Первая строка"
            />
          </label>
          <button className="primary-button">{tr("Сохранить")}</button>
        </form>
      ) : (
        <>
          {!lines.length &&
            (busy ? (
              <p className="lyrics-status">
                <LoaderCircle className="spin" size={16} />
                {tr("Ищем…")}
              </p>
            ) : (
              !error && (
                <p>
                  {tr(
                    "Найди текст песни или добавь свой. Сохранённый текст доступен без сети.",
                  )}
                </p>
              )
            ))}
          {lyrics && timed && (
            <small className="subtle">
              {lyrics.source} · {tr("Нажми на строку, чтобы перемотать")}
            </small>
          )}
        </>
      )}
    </Modal>
  );
}

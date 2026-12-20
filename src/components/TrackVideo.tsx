import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, saveTrack } from "../core/db";
import type { Track } from "../core/model";
import { usePlayer } from "../core/player";
import { useSettings } from "../core/settings";
import { task } from "../core/ui";
import { tr } from "../core/i18n";
import { Modal } from "./common";
export function TrackVideo({
  track,
  onClose,
}: {
  track: Track;
  onClose: () => void;
}) {
  const stored = useLiveQuery(() => db.tracks.get(track.id), [track.id]),
    media = useLiveQuery(() => db.videos.get(track.id), [track.id]);
  const [url, setUrl] = useState(stored?.videoUrl || track.videoUrl || ""),
    [source, setSource] = useState(""),
    [error, setError] = useState(""),
    [loop, setLoop] = useState(true);
  const video = useRef<HTMLVideoElement>(null),
    rate = useSettings((s) => s.rate),
    trackEffects = usePlayer((s) => s.trackEffects);
  useEffect(() => {
    setUrl(stored?.videoUrl || track.videoUrl || "");
  }, [stored?.videoUrl, track.videoUrl]);
  useEffect(() => {
    if (media) {
      const value = URL.createObjectURL(media.blob);
      setSource(value);
      return () => URL.revokeObjectURL(value);
    }
    setSource(stored?.videoUrl || track.videoUrl || "");
  }, [media, stored?.videoUrl, track.videoUrl]);
  useEffect(() => {
    const timer = setInterval(() => {
      const v = video.current,
        p = usePlayer.getState();
      if (!v) return;
      if (p.queue[p.index]?.id !== track.id) {
        v.pause();
        return;
      }
      const target =
        loop && v.duration > 0 ? p.position % v.duration : p.position;
      if (Number.isFinite(target) && Math.abs(v.currentTime - target) > 0.75)
        try {
          v.currentTime = target;
        } catch {}
      v.playbackRate = trackEffects?.rate ?? rate;
      if (p.playing && v.paused) void v.play().catch(() => {});
      if (!p.playing && !v.paused) v.pause();
    }, 250);
    return () => clearInterval(timer);
  }, [track.id, source, rate, trackEffects?.rate, loop]);
  return (
    <Modal title={tr("Видео к треку")} onClose={onClose} wide>
      <h3>{track.title}</h3>
      {source ? (
        <video
          className="track-video"
          ref={video}
          src={source}
          muted
          playsInline
          loop={loop}
          onError={() =>
            setError(
              tr(
                "Не удалось открыть видео. Проверь формат и прямую ссылку на файл.",
              ),
            )
          }
        />
      ) : (
        <p>
          {tr(
            "Прикрепи своё видео или прямую HTTPS-ссылку на MP4/WebM. Видео следует за музыкой и играет без собственного звука.",
          )}
        </p>
      )}
      <label>
        <input
          type="checkbox"
          checked={loop}
          onChange={(e) => setLoop(e.target.checked)}
        />
        {tr("Зациклить короткое видео")}
      </label>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task(async () => {
            const parsed = new URL(url);
            if (
              parsed.protocol !== "https:" ||
              parsed.username ||
              parsed.password
            )
              throw Error(tr("Нужна HTTPS-ссылка"));
            await saveTrack(track);
            await db.tracks.update(track.id, {
              videoUrl: parsed.href,
              updatedAt: Date.now(),
            });
            await db.videos.delete(track.id);
            setError("");
          });
        }}
      >
        <label className="field">
          {tr("Прямая ссылка на видео")}
          <input
            type="url"
            value={url}
            maxLength={2048}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <button className="secondary-button" disabled={!url}>
          {tr("Сохранить ссылку")}
        </button>
      </form>
      <label className="field">
        {tr("Видео с устройства")}
        <input
          type="file"
          accept="video/mp4,video/webm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file)
              task(async () => {
                if (file.size > 200 * 1024 * 1024)
                  throw Error(tr("Максимальный размер видео — 200 МБ"));
                if (!["video/mp4", "video/webm"].includes(file.type))
                  throw Error(tr("Нужен MP4 или WebM"));
                await saveTrack(track);
                await db.videos.put({ id: track.id, blob: file });
                setError("");
              });
            e.target.value = "";
          }}
        />
      </label>
      <p className="subtle">
        {tr(
          "Файл видео остаётся на этом устройстве. Ссылка синхронизируется вместе с библиотекой.",
        )}
      </p>
      <button
        onClick={() =>
          task(async () => {
            await db.videos.delete(track.id);
            await db.tracks.update(track.id, {
              videoUrl: undefined,
              updatedAt: Date.now(),
            });
            setUrl("");
          })
        }
      >
        {tr("Убрать видео")}
      </button>
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

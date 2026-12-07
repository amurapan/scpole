import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { captureMusic, recognize, type Match } from "../core/recognition";
import { searchRemote } from "../core/api";
import type { Track } from "../core/model";
import { tr } from "../core/i18n";
import { TrackList, type TrackAction } from "./TrackList";
import { Modal } from "./common";
import { pause } from "../core/player";
export function Recognize({
  onClose,
  onAction,
  autoStart = 0,
}: {
  autoStart?: number;
  onClose: () => void;
  onAction: TrackAction;
}) {
  const [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [match, setMatch] = useState<Match["track"]>(),
    [tracks, setTracks] = useState<Track[]>([]),
    [device, setDevice] = useState(
      localStorage.getItem("pole-recognition-device") === "true",
    );
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (autoStart && (!abort.current || abort.current.signal.aborted))
      void start();
  }, [autoStart]);
  async function start() {
    const controller = new AbortController();
    abort.current = controller;
    setError("");
    setMatch(undefined);
    setTracks([]);
    pause();
    try {
      setStatus(tr("Слушаем 12 секунд…"));
      const pcm = await captureMusic(device, controller.signal);
      setStatus(tr("Определяем трек…"));
      const result = await recognize(pcm, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.track) {
        setError(
          tr(
            "Не удалось узнать музыку. Поднеси телефон ближе и попробуй ещё раз.",
          ),
        );
        return;
      }
      setMatch(result.track);
      setStatus(tr("Находим запись для прослушивания…"));
      const found = await Promise.allSettled(
        ["youtube", "soundcloud"].map((s) =>
          searchRemote(
            `${result.track!.subtitle} ${result.track!.title}`.slice(0, 200),
            s as "youtube" | "soundcloud",
            controller.signal,
          ),
        ),
      );
      if (!controller.signal.aborted)
        setTracks(
          found.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
        );
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? tr("Разреши доступ к микрофону для распознавания")
            : e instanceof Error
              ? tr(e.message)
              : String(e),
        );
    } finally {
      if (abort.current === controller) {
        setStatus("");
        abort.current = null;
      }
    }
  }
  return (
    <Modal title={tr("Узнать музыку")} onClose={onClose}>
      <p>
        {tr(
          "Короткий звуковой отпечаток отправляется в Shazam. Аудиозапись не сохраняется. Неофициальный бесплатный сервис может быть недоступен.",
        )}
      </p>
      {Capacitor.isNativePlatform() && (
        <label>
          <input
            type="checkbox"
            checked={device}
            disabled={!!status}
            onChange={(e) => {
              setDevice(e.target.checked);
              localStorage.setItem(
                "pole-recognition-device",
                String(e.target.checked),
              );
            }}
          />
          {tr("Звук другого приложения")}
        </label>
      )}
      <p>
        {device
          ? tr(
              "После разрешения захвата вернись в приложение с музыкой. Некоторые приложения запрещают захват.",
            )
          : tr("Включи музыку рядом с микрофоном.")}
      </p>
      <button
        className="primary-button"
        disabled={!!status}
        onClick={() => void start()}
      >
        {tr("Узнать музыку")}
      </button>
      {status && (
        <>
          <p role="status">{status}</p>
          <button
            onClick={() => {
              abort.current?.abort();
              setStatus("");
            }}
          >
            {tr("Отмена")}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {match && (
        <>
          <h2>{match.title}</h2>
          <p>{match.subtitle}</p>
          {match.sections
            ?.flatMap((s) => s.metadata || [])
            .map((m, i) => (
              <p key={i}>
                {m.title}: {m.text}
              </p>
            ))}
          <a
            target="_blank"
            rel="noreferrer"
            href={`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(match.subtitle)}`}
          >
            {tr("Подробнее об исполнителе")}
          </a>
          <p>
            {tr(
              "Выбери найденную запись. В меню трека доступны плейлисты и радио.",
            )}
          </p>
        </>
      )}
      <TrackList
        tracks={tracks}
        onAction={(a, t) => {
          onClose();
          onAction(a, t);
        }}
      />
    </Modal>
  );
}

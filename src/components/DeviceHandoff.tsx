import { usePlaybackView } from "../core/playback-view";
import { QRScanner } from "./QRScanner";
import { useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { useSettings } from "../core/settings";
import { usePlayer, playQueue, seek, pause } from "../core/player";
import { trackSchema } from "../core/model";
import { api } from "../core/api";
import { catalogConnection } from "../core/catalog";
import { validateServerAddress } from "../core/network";
import { tr } from "../core/i18n";
import { task, notify } from "../core/ui";
export function DeviceHandoff() {
  const player = usePlaybackView(),
    prefs = useSettings();
  const [scanning, setScanning] = useState(false);
  const [qr, setQr] = useState(""),
    [candidate, setCandidate] = useState<{ url: string; token: string } | null>(
      null,
    ),
    [busy, setBusy] = useState(false);
  const desktop = (
    window as unknown as {
      poleDesktop?: {
        network: (enabled?: boolean) => Promise<{ urls: string[] }>;
        bootstrap: () => Promise<{ token: string }>;
      };
    }
  ).poleDesktop;
  async function invite() {
    if (!desktop) return;
    const status = await desktop.network(true);
    if (!status.urls[0]) throw Error(tr("Подключись к Wi-Fi"));
    const { token } = await desktop.bootstrap();
    setQr(
      await QRCode.toDataURL(
        JSON.stringify({ pole: 1, url: status.urls[0], token }),
        { width: 280, margin: 2 },
      ),
    );
  }
  async function scan(file: File) {
    if (file.size > 20 * 1024 * 1024)
      throw Error(tr("Изображение слишком большое"));
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const c = document.createElement("canvas");
    c.width = image.width * scale;
    c.height = image.height * scale;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(image, 0, 0, c.width, c.height);
    image.close();
    const data = ctx.getImageData(0, 0, c.width, c.height),
      code = jsQR(data.data, data.width, data.height);
    if (!code) throw Error(tr("QR-код не найден"));
    const value = JSON.parse(code.data);
    if (
      value.pole !== 1 ||
      typeof value.token !== "string" ||
      value.token.length < 24 ||
      value.token.length > 200
    )
      throw Error(tr("Неверный код устройства"));
    setCandidate({ url: validateServerAddress(value.url), token: value.token });
  }
  async function transfer(receive: boolean) {
    setBusy(true);
    try {
      const connection = await catalogConnection();
      if (receive) {
        const { offer } = await api<{
          offer: {
            id: string;
            queue: unknown[];
            index: number;
            position: number;
          } | null;
        }>("/handoff", {}, 10000, connection);
        if (!offer) throw Error(tr("Нет ожидающей передачи"));
        const tracks = offer.queue.map((t) => trackSchema.parse(t));
        await playQueue(tracks, offer.index);
        if (usePlayer.getState().error)
          throw Error(usePlayer.getState().error!);
        // Native setQueue resolves before the decoder starts. Do not consume an
        // offer until playback actually succeeds, so failed transfers can retry.
        if (!usePlayer.getState().playing)
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => {
              unsubscribe();
              reject(Error(tr("Не удалось воспроизвести трек")));
            }, 60000);
            const unsubscribe = usePlayer.subscribe((s) => {
              if (!s.playing && !s.error) return;
              clearTimeout(timer);
              unsubscribe();
              if (s.error) reject(Error(s.error));
              else resolve();
            });
          });
        seek(offer.position);
        await api(
          `/handoff/${offer.id}`,
          { method: "DELETE" },
          10000,
          connection,
        );
      } else {
        await api(
          "/handoff",
          {
            method: "PUT",
            body: JSON.stringify({
              queue: player.queue,
              index: player.index,
              position: usePlayer.getState().position,
            }),
          },
          10000,
          connection,
        );
        pause();
        notify(tr("Открой Поле на другом устройстве и нажми «Принять»."));
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="settings-card handoff-card">
      {scanning && (
        <QRScanner
          onClose={() => setScanning(false)}
          onResult={(text) => {
            setScanning(false);
            try {
              const value = JSON.parse(text);
              if (
                value.pole !== 1 ||
                typeof value.token !== "string" ||
                value.token.length < 24 ||
                value.token.length > 200
              )
                throw Error(tr("Неверный код устройства"));
              setCandidate({
                url: validateServerAddress(value.url),
                token: value.token,
              });
            } catch (e) {
              notify(e instanceof Error ? e.message : String(e));
            }
          }}
        />
      )}
      <h2>{tr("Продолжить на другом устройстве")}</h2>
      <p>
        {tr(
          "Оба устройства в одной Wi-Fi-сети; компьютер с Полем должен быть включён. Передаются очередь и позиция. Локальные файлы должны быть доступны на принимающем устройстве.",
        )}
      </p>
      <button className="secondary-button" onClick={() => setScanning(true)}>
        {tr("Сканировать QR-код")}
      </button>
      {desktop && (
        <button className="secondary-button" onClick={() => task(invite)}>
          {tr("Показать QR подключения")}
        </button>
      )}
      {qr && (
        <>
          <img
            src={qr}
            width="280"
            height="280"
            alt={tr("Личный код подключения")}
          />
          <p>
            {tr(
              "Этот код даёт доступ к личной библиотеке. Показывай только своим устройствам.",
            )}
          </p>
          <button className="text-button" onClick={() => setQr("")}>
            {tr("Скрыть")}
          </button>
        </>
      )}
      <label>
        {tr("Подключиться по фотографии QR")}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) task(() => scan(f));
          }}
        />
      </label>
      {candidate && (
        <div>
          <p>{candidate.url}</p>
          <button
            className="primary-button"
            onClick={() => {
              prefs.set({ serverUrl: candidate.url, token: candidate.token });
              setCandidate(null);
            }}
          >
            {tr("Подключить моё устройство")}
          </button>
          <button className="text-button" onClick={() => setCandidate(null)}>
            {tr("Отмена")}
          </button>
        </div>
      )}
      <div className="button-row">
        <button
          className="secondary-button"
          disabled={busy || !player.queue.length || !prefs.serverUrl}
          onClick={() => task(() => transfer(false))}
        >
          {tr("Передать прослушивание")}
        </button>
        <button
          className="secondary-button"
          disabled={busy || !prefs.serverUrl}
          onClick={() => task(() => transfer(true))}
        >
          {tr("Принять прослушивание")}
        </button>
      </div>
    </section>
  );
}

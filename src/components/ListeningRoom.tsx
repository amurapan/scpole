import { RoomSocial, type SocialRoom } from "./RoomSocial";
import { usePlaybackView } from "../core/playback-view";
import { QRScanner } from "./QRScanner";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { api } from "../core/api";
import { catalogConnection } from "../core/catalog";
import { useSettings } from "../core/settings";
import { validateServerAddress } from "../core/network";
import { addToQueue } from "../core/player";
import { type Track } from "../core/model";
import { tr, localizeError } from "../core/i18n";
import { task, report } from "../core/ui";
interface Room extends SocialRoom {
  id: string;
  name: string;
  secret: string;
  queue: { id: string; guest: string; track: Track; votes: number }[];
  limit: number;
  voting: boolean;
}
interface Invitation {
  url: string;
  room: string;
  secret: string;
}
function parseInvitation(value: string): Invitation {
  const data = JSON.parse(
    decodeURIComponent(
      value.includes("#room=") ? value.split("#room=")[1] : value,
    ),
  );
  validateServerAddress(data.url);
  if (!/^[\w-]{5,80}$/.test(data.room) || !/^[\w-]{20,100}$/.test(data.secret))
    throw Error(tr("Неверное приглашение"));
  return data;
}
export function ListeningRoom() {
  const [publicRooms, setPublicRooms] = useState<
    { id: string; name: string; count: number }[]
  >([]);
  const [roomSource, setRoomSource] = useState("youtube");
  const [roomQuery, setRoomQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Track[]>([]);
  const [scanning, setScanning] = useState(false);
  const prefs = useSettings(),
    player = usePlaybackView();
  const [room, setRoom] = useState<Room | null>(null),
    [guest, setGuest] = useState<Invitation | null>(null),
    [invite, setInvite] = useState(""),
    [qr, setQr] = useState(""),
    [input, setInput] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [guestId] = useState(() => {
    let id = localStorage.getItem("pole-guest");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("pole-guest", id);
    }
    return id;
  });
  const desktop = (
    window as unknown as {
      poleDesktop?: {
        network: (enabled?: boolean) => Promise<{ urls: string[] }>;
      };
    }
  ).poleDesktop;
  const send = async <T,>(action: string, body: object = {}) => {
    const g = guest || {
      url: (await catalogConnection()).url,
      room: room!.id,
      secret: room!.secret,
    };
    return api<T>(
      `/rooms/${g.room}/guest/${action}`,
      {
        method: "POST",
        body: JSON.stringify({ secret: g.secret, guest: guestId, ...body }),
      },
      action === "search" ? 90000 : 10000,
      { url: g.url, token: "" },
    );
  };
  useEffect(() => {
    if (!room) return;
    let active = true,
      pending = false;
    const timer = setInterval(() => {
      if (pending) return;
      pending = true;
      send<Room>("read")
        .then((r) => {
          if (active) setRoom((old) => ({ ...r, secret: old!.secret }));
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => (pending = false));
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [room?.id, guest?.url]);
  useEffect(() => {
    if (location.hash.startsWith("#room=")) {
      try {
        const g = parseInvitation(location.href);
        setGuest(g);
        setInput(location.href);
      } catch (e) {
        report(e);
      }
    }
  }, []);
  async function create() {
    setBusy(true);
    setError("");
    try {
      const status = await desktop?.network(true);
      const connection = await catalogConnection();
      const r = await api<Room>(
        "/rooms",
        {
          method: "POST",
          body: JSON.stringify({ name: tr("Вечер в Поле") }),
        },
        10000,
        connection,
      );
      const url = status?.urls[0] || prefs.serverUrl;
      validateServerAddress(url);
      const link = `${url}/#room=${encodeURIComponent(JSON.stringify({ url, room: r.id, secret: r.secret }))}`;
      setRoom(r);
      setGuest(null);
      setInvite(link);
      setQr(await QRCode.toDataURL(link, { width: 280, margin: 2 }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function join(value = input) {
    setBusy(true);
    setError("");
    try {
      const g = parseInvitation(value);
      const r = await api<Room>(
        `/rooms/${g.room}/guest/read`,
        {
          method: "POST",
          body: JSON.stringify({ secret: g.secret, guest: guestId }),
        },
        10000,
        { url: g.url, token: "" },
      );
      setGuest(g);
      setRoom({ ...r, secret: g.secret });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function scan(file: File) {
    if (file.size > 20 * 1024 * 1024)
      throw Error(tr("Изображение слишком большое"));
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width * scale;
    canvas.height = bitmap.height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height),
      code = jsQR(pixels.data, pixels.width, pixels.height);
    if (!code) throw Error(tr("QR-код не найден"));
    setInput(code.data);
    await join(code.data);
  }
  async function host(action: string, value?: unknown) {
    const r = await api<Room>(
      `/rooms/${room!.id}/host`,
      {
        method: "POST",
        body: JSON.stringify({ action, value }),
      },
      10000,
      await catalogConnection(),
    );
    if (action === "close") {
      setRoom(null);
      setQr("");
      setInvite("");
    } else setRoom((old) => ({ ...r, secret: old!.secret }));
  }
  return (
    <section className="listening-room">
      <h2>{tr("Слушаем вместе")}</h2>
      {!room && (
        <details className="help-details">
          <summary>{tr("Открытые комнаты")}</summary>
          <p>{tr("Комнаты на подключённом обработчике Поля")}</p>
          <button
            onClick={() =>
              task(async () =>
                setPublicRooms(
                  await api(
                    "/rooms/public",
                    {},
                    10000,
                    await catalogConnection(),
                  ),
                ),
              )
            }
          >
            {tr("Обновить список комнат")}
          </button>
          {publicRooms.map((r) => (
            <button
              key={r.id}
              className="source-result"
              disabled={r.count >= 10}
              onClick={() =>
                task(async () => {
                  const c = await catalogConnection();
                  const invite = await api<Room>(
                    `/rooms/${r.id}/join`,
                    { method: "POST" },
                    10000,
                    c,
                  );
                  await join(
                    JSON.stringify({
                      url: c.url,
                      room: r.id,
                      secret: invite.secret,
                    }),
                  );
                })
              }
            >
              {r.name} · {r.count}/10
            </button>
          ))}
        </details>
      )}
      {scanning && (
        <QRScanner
          onClose={() => setScanning(false)}
          onResult={(text) => {
            setScanning(false);
            void join(text);
          }}
        />
      )}
      <button onClick={() => setScanning(true)}>
        {tr("Сканировать QR-код")}
      </button>
      <p>
        {tr(
          "Подключись к доступному серверу Поля. Приглашение открывает комнату, общую очередь, чат и совместное прослушивание.",
        )}
      </p>
      {!room ? (
        <>
          <button disabled={busy || !desktop} onClick={() => void create()}>
            {tr("Создать комнату на компьютере")}
          </button>
          <label>
            {tr("Приглашение")}
            <input value={input} onChange={(e) => setInput(e.target.value)} />
          </label>
          <button disabled={busy || !input} onClick={() => void join()}>
            {tr("Присоединиться")}
          </button>
          <label>
            {tr("Сканировать QR с фотографии")}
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
        </>
      ) : (
        <>
          <h3>{room.name}</h3>
          <RoomSocial
            room={room}
            guestId={guestId}
            guest={guest}
            send={send}
            host={host}
          />
          <label>
            {tr("Найти трек для общей очереди")}
            <input
              value={roomQuery}
              maxLength={200}
              onChange={(e) => setRoomQuery(e.target.value)}
            />
          </label>
          <label>
            {tr("Альбом / источник")}
            <select
              value={roomSource}
              onChange={(e) => setRoomSource(e.target.value)}
            >
              <option value="youtube">YouTube</option>
              <option value="soundcloud">SoundCloud</option>
            </select>
          </label>
          <button
            disabled={busy || roomQuery.trim().length < 2}
            onClick={() =>
              task(async () => {
                setBusy(true);
                try {
                  const r = await send<{ tracks: Track[] }>("search", {
                    query: roomQuery,
                    source: roomSource,
                  });
                  setSuggestions(r.tracks);
                } finally {
                  setBusy(false);
                }
              })
            }
          >
            {tr("Найти")}
          </button>
          {suggestions.map((t) => (
            <button
              className="source-result"
              key={t.id}
              onClick={() =>
                task(async () => {
                  const r = await send<Room>("add", { track: t });
                  setRoom({ ...r, secret: room.secret });
                  setSuggestions((prev) => prev.filter((x) => x.id !== t.id));
                })
              }
            >
              {t.title} · {t.artist} +
            </button>
          ))}
          {qr && (
            <>
              <img
                src={qr}
                width="280"
                height="280"
                alt={tr("Приглашение в комнату")}
              />
              <button
                onClick={() =>
                  task(() => navigator.clipboard.writeText(invite))
                }
              >
                {tr("Скопировать приглашение")}
              </button>
            </>
          )}
          {!guest && (
            <>
              <label>
                {tr("Заявок на гостя")}
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={room.limit}
                  onChange={(e) =>
                    task(() => host("limit", Number(e.target.value)))
                  }
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={room.voting}
                  onChange={(e) => task(() => host("voting", e.target.checked))}
                />
                {tr("Голосование")}
              </label>
            </>
          )}
          <button
            disabled={
              !player.queue[player.index] ||
              ["local", "spotify"].includes(player.queue[player.index]?.source)
            }
            onClick={() =>
              task(async () => {
                const r = await send<Room>("add", {
                  track: player.queue[player.index],
                });
                setRoom({ ...r, secret: room.secret });
              })
            }
          >
            {tr("Предложить текущий трек")}
          </button>
          {[...room.queue]
            .sort((a, b) => b.votes - a.votes)
            .map((item) => (
              <div className="room-request" key={item.id}>
                <span>
                  {item.track.title}
                  <small>{item.track.artist}</small>
                </span>
                <button
                  disabled={!room.voting}
                  onClick={() =>
                    task(async () => {
                      const r = await send<Room>("vote", { item: item.id });
                      setRoom({ ...r, secret: room.secret });
                    })
                  }
                >
                  ♥ {item.votes}
                </button>
                {!guest && (
                  <>
                    <button
                      onClick={() =>
                        task(async () => {
                          await addToQueue(item.track);
                          await host("remove", item.id);
                        })
                      }
                    >
                      {tr("В очередь")}
                    </button>
                    <button onClick={() => task(() => host("remove", item.id))}>
                      {tr("Отклонить")}
                    </button>
                  </>
                )}
              </div>
            ))}
          <button
            onClick={() => {
              if (guest) {
                setRoom(null);
                setGuest(null);
              } else task(() => host("close"));
            }}
          >
            {tr(guest ? "Выйти" : "Закрыть комнату")}
          </button>
        </>
      )}
      {error && (
        <p role="alert">{localizeError(error.replace(/^Error:\s*/, ""))}</p>
      )}
    </section>
  );
}

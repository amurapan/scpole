import { useEffect, useRef, useState } from "react";
import {
  chatIdentity,
  encryptMessage,
  decryptMessage,
  type ChatIdentity,
} from "../core/room-crypto";
import { setRoomStream } from "../core/room-stream";
import { playQueue, pause, seek, togglePlay, usePlayer } from "../core/player";
import { api } from "../core/api";
import { catalogConnection } from "../core/catalog";
import type { Track } from "../core/model";
import { task } from "../core/ui";
import { tr } from "../core/i18n";
interface Message {
  id: string;
  sender: string;
  at: number;
  ciphertext: string;
  iv: string;
  recipient?: string;
}
export interface SocialRoom {
  id: string;
  secret: string;
  public?: boolean;
  participants?: { id: string; name: string; publicKey: string }[];
  messages?: Message[];
  serverTime?: number;
  playback?: {
    track: Track | null;
    playing: boolean;
    position: number;
    duration: number;
    at: number;
  } | null;
}
export function RoomSocial({
  room,
  guestId,
  guest,
  send,
  host,
}: {
  room: SocialRoom;
  guestId: string;
  guest: { url: string } | null;
  send: <T>(action: string, body?: object) => Promise<T>;
  host: (action: string, value?: unknown) => Promise<void>;
}) {
  const [sync, setSync] = useState(false),
    [name, setName] = useState(
      localStorage.getItem("pole-chat-name") || tr("Слушатель"),
    ),
    [recipient, setRecipient] = useState(""),
    [message, setMessage] = useState(""),
    [decoded, setDecoded] = useState<
      { id: string; sender: string; text: string; recipient?: string }[]
    >([]),
    [error, setError] = useState(""),
    [saved, setSaved] = useState<string[]>(() => {
      try {
        return JSON.parse(localStorage.getItem("pole-saved-messages") || "[]");
      } catch {
        return [];
      }
    }),
    [showSaved, setShowSaved] = useState(false),
    [allowDirect, setAllowDirect] = useState(true);
  const decodedCache = useRef(
    new Map<
      string,
      { id: string; sender: string; text: string; recipient?: string }
    >(),
  );
  const identity = useRef<ChatIdentity | null>(null),
    roomRef = useRef(room),
    sendRef = useRef(send),
    busy = useRef(false),
    resolver = useRef<(() => void) | undefined>(undefined),
    sentPlayback = useRef("");
  roomRef.current = room;
  sendRef.current = send;
  useEffect(() => {
    let active = true;
    void chatIdentity()
      .then((value) => {
        if (active) {
          identity.current = value;
          void sendRef
            .current("read", { name, publicKey: value.publicKey })
            .catch((e) => setError(e.message));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const beat = () =>
      void sendRef
        .current("read", { name, publicKey: identity.current?.publicKey || "" })
        .catch((e) => setError(e.message));
    beat();
    const timer = setInterval(beat, 10000);
    return () => clearInterval(timer);
  }, [name, room.id]);
  useEffect(() => {
    if (guest) return;
    let pending = false;
    const publish = async () => {
      if (pending) return;
      const p = usePlayer.getState(),
        t = p.queue[p.index];
      const signature = JSON.stringify([
        t?.id,
        p.playing,
        Math.floor(p.position / 5),
      ]);
      if (signature === sentPlayback.current) return;
      pending = true;
      try {
        await api(
          `/rooms/${room.id}/playback`,
          {
            method: "PUT",
            body: JSON.stringify({
              track: t && !["local", "spotify"].includes(t.source) ? t : null,
              playing: p.playing,
              position: p.position,
              duration: p.duration,
            }),
          },
          10000,
          await catalogConnection(),
        );
        sentPlayback.current = signature;
      } catch (e) {
        setError((e as Error).message);
      } finally {
        pending = false;
      }
    };
    void publish();
    const timer = setInterval(() => void publish(), 1000);
    return () => clearInterval(timer);
  }, [room.id, !!guest]);
  useEffect(() => {
    if (!guest || !sync) return;
    const align = async () => {
      if (busy.current) return;
      const r = roomRef.current,
        remote = r.playback;
      if (!remote?.track) {
        pause();
        return;
      }
      busy.current = true;
      try {
        const t = remote.track,
          p = usePlayer.getState();
        if (p.queue[p.index]?.id !== t.id) {
          resolver.current?.();
          resolver.current = setRoomStream(t.id, async () => {
            const r = await sendRef.current<{ path: string }>("stream");
            return guest.url + r.path;
          });
          await playQueue([t]);
        }
        const target =
          remote.position +
          (remote.playing
            ? Math.max(0, ((r.serverTime || remote.at) - remote.at) / 1000)
            : 0);
        const current = usePlayer.getState();
        if (Math.abs(current.position - target) > 1.2)
          seek(Math.min(remote.duration || t.duration, target));
        if (remote.playing && !current.playing && !current.busy)
          await togglePlay();
        if (!remote.playing && current.playing) pause();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        busy.current = false;
      }
    };
    void align();
  }, [room.playback?.at, sync, guest?.url]);
  useEffect(
    () => () => {
      resolver.current?.();
    },
    [],
  );
  useEffect(() => {
    let active = true;
    void (async () => {
      const key = identity.current;
      if (!key) return;
      const messages = (room.messages || []).filter(
        (m) =>
          !m.recipient ||
          (allowDirect && (m.sender === guestId || m.recipient === guestId)),
      );
      const rows = await Promise.all(
        messages.map(async (m) => {
          try {
            if (decodedCache.current.has(m.id))
              return decodedCache.current.get(m.id)!;
            const peer = m.recipient
              ? room.participants?.find(
                  (p) =>
                    p.id === (m.sender === guestId ? m.recipient : m.sender),
                )?.publicKey
              : undefined;
            if (m.recipient && !peer) return null;
            const text = await decryptMessage(m, room.secret, key, peer);
            const row = {
              id: m.id,
              sender:
                room.participants?.find((p) => p.id === m.sender)?.name ||
                tr("Слушатель"),
              text,
              recipient: m.recipient,
            };
            decodedCache.current.set(m.id, row);
            if (decodedCache.current.size > 300)
              decodedCache.current.delete(
                decodedCache.current.keys().next().value!,
              );
            return row;
          } catch {
            return null;
          }
        }),
      );
      if (active)
        setDecoded(rows.filter((r): r is NonNullable<typeof r> => !!r));
    })();
    return () => {
      active = false;
    };
  }, [room.messages, room.participants, allowDirect, guestId, room.secret]);
  async function post() {
    if (!identity.current) throw Error(tr("Шифрование ещё не готово"));
    const peer = recipient
      ? room.participants?.find((p) => p.id === recipient)?.publicKey
      : undefined;
    if (recipient && !peer)
      throw Error(tr("Участник ещё не подключил шифрованный чат"));
    const encrypted = await encryptMessage(
      message.trim(),
      room.secret,
      identity.current,
      peer,
    );
    await send("message", {
      message: { ...encrypted, ...(recipient ? { recipient } : {}) },
    });
    setMessage("");
  }
  return (
    <section className="room-social">
      <div className="room-social-top">
        <strong>
          {tr("Участники")}: {room.participants?.length || 1}/10
        </strong>
        {!guest && (
          <label>
            <input
              type="checkbox"
              checked={!!room.public}
              onChange={(e) => task(() => host("public", e.target.checked))}
            />
            {tr("Публичная комната")}
          </label>
        )}
      </div>
      <label className="field">
        {tr("Имя в комнате")}
        <input
          value={name}
          maxLength={40}
          onChange={(e) => {
            setName(e.target.value);
            localStorage.setItem("pole-chat-name", e.target.value);
          }}
        />
      </label>
      <div className="room-members">
        {room.participants?.map((p) => (
          <span key={p.id}>
            {p.name}
            {p.id === guestId ? " · " + tr("Ты") : ""}
          </span>
        ))}
      </div>
      {guest && (
        <label>
          <input
            type="checkbox"
            checked={sync}
            onChange={(e) => {
              setSync(e.target.checked);
              if (!e.target.checked) {
                resolver.current?.();
                pause();
              }
            }}
          />
          {tr("Слушать синхронно с ведущим")}
        </label>
      )}
      {room.playback?.track && (
        <p>
          {room.playback.track.artist} — {room.playback.track.title}
        </p>
      )}
      <h3>{tr("Чат комнаты")}</h3>
      <p className="subtle">
        {tr(
          "Сообщения зашифрованы на устройстве. Общий чат читают участники с приглашением. Личные сообщения используют ключи двух участников; переписка комнаты хранится до её закрытия.",
        )}
      </p>
      <div className="button-row">
        <button onClick={() => setShowSaved(false)} aria-pressed={!showSaved}>
          {tr("Сообщения")}
        </button>
        <button onClick={() => setShowSaved(true)} aria-pressed={showSaved}>
          {tr("Избранное")}
        </button>
      </div>
      <div className="room-messages" aria-live="polite">
        {showSaved
          ? saved.map((text, i) => (
              <div key={i}>
                <p>{text}</p>
                <button
                  onClick={() => {
                    const items = saved.filter((_, j) => j !== i);
                    setSaved(items);
                    localStorage.setItem(
                      "pole-saved-messages",
                      JSON.stringify(items),
                    );
                  }}
                >
                  {tr("Удалить")}
                </button>
              </div>
            ))
          : decoded.map((m) => (
              <div key={m.id}>
                <strong>
                  {m.sender}
                  {m.recipient ? " · " + tr("Личное") : ""}
                </strong>
                <p>{m.text}</p>
                <button
                  onClick={() => {
                    const items = [...saved, m.text].slice(-200);
                    setSaved(items);
                    localStorage.setItem(
                      "pole-saved-messages",
                      JSON.stringify(items),
                    );
                  }}
                >
                  {tr("Сохранить")}
                </button>
              </div>
            ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task(post);
        }}
      >
        <label className="field">
          {tr("Кому")}
          <select
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
          >
            <option value="">{tr("Всем в комнате")}</option>
            {room.participants
              ?.filter((p) => p.id !== guestId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          {tr("Сообщение")}
          <textarea
            value={message}
            maxLength={3000}
            rows={3}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        <div className="button-row">
          <button className="primary-button" disabled={!message.trim()}>
            {tr("Отправить")}
          </button>
          <button
            type="button"
            onClick={() => {
              const p = usePlayer.getState(),
                t = p.queue[p.index];
              if (t)
                setMessage(`${t.artist} — ${t.title}\n${t.sourceUrl || ""}`);
            }}
          >
            {tr("Поделиться треком")}
          </button>
        </div>
      </form>
      <label>
        <input
          type="checkbox"
          checked={allowDirect}
          onChange={(e) => setAllowDirect(e.target.checked)}
        />
        {tr("Показывать личные сообщения")}
      </label>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

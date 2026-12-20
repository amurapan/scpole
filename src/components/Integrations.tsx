import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../core/db";
import {
  desktopIntegrations,
  flushListens,
  integrationApi,
  useIntegrations,
} from "../core/integrations";
import { tr } from "../core/i18n";
interface Status {
  listenbrainz: boolean;
  lastfm: boolean;
  user: string;
  hasLastfmKey: boolean;
}
export function Integrations() {
  const s = useIntegrations(),
    [token, setToken] = useState(""),
    [key, setKey] = useState(""),
    [secret, setSecret] = useState(""),
    [url, setUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState<Status | null>(null);
  const pending = useLiveQuery(() => db.scrobbles.count(), []) || 0;
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    void integrationApi<Status>()
      .then((r) => {
        if (active) setStatus(r);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="studio-panel">
      <h2>{tr("Интеграции")}</h2>
      <p>
        {tr(
          "Отправка истории включается отдельно. Ключи сервисов хранятся в обработчике Поля и не входят в экспорт библиотеки.",
        )}
      </p>
      <div className="integration-card">
        <h3>ListenBrainz</h3>
        <p>
          <a
            href="https://listenbrainz.org/settings/"
            target="_blank"
            rel="noreferrer"
          >
            {tr("Получить токен")}
          </a>
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void work(async () => {
              setStatus(
                await integrationApi<Status>(
                  "",
                  { listenbrainz: token },
                  "PUT",
                ),
              );
              setToken("");
              s.set({ listenbrainz: true });
            });
          }}
        >
          <label className="field">
            {tr("Токен ListenBrainz")}
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <button disabled={busy || !token} className="secondary-button">
            {tr("Подключить")}
          </button>
        </form>
        {status?.listenbrainz && (
          <label>
            <input
              type="checkbox"
              checked={s.listenbrainz}
              onChange={(e) => s.set({ listenbrainz: e.target.checked })}
            />
            {tr("Отправлять прослушивания в ListenBrainz")}
          </label>
        )}
      </div>
      <div className="integration-card">
        <h3>Last.fm {status?.user && `· ${status.user}`}</h3>
        <p>
          <a
            href="https://www.last.fm/api/account/create"
            target="_blank"
            rel="noreferrer"
          >
            {tr("Зарегистрировать приложение Last.fm")}
          </a>
        </p>
        <label className="field">
          API key
          <input
            value={key}
            autoComplete="off"
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <label className="field">
          Shared secret
          <input
            type="password"
            autoComplete="off"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
        </label>
        <button
          disabled={busy || (!status?.hasLastfmKey && (!key || !secret))}
          className="secondary-button"
          onClick={() =>
            void work(async () => {
              if (key && secret)
                setStatus(
                  await integrationApi<Status>(
                    "",
                    { apiKey: key, secret },
                    "PUT",
                  ),
                );
              const r = await integrationApi<{ url: string }>(
                "/lastfm/start",
                {},
              );
              setUrl(r.url);
              setSecret("");
            })
          }
        >
          {tr("Начать подключение")}
        </button>
        {url && (
          <div className="button-row">
            <a href={url} target="_blank" rel="noreferrer">
              {tr("Разрешить доступ на Last.fm")}
            </a>
            <button
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  setStatus(
                    await integrationApi<Status>("/lastfm/complete", {}),
                  );
                  s.set({ lastfm: true });
                  setUrl("");
                })
              }
            >
              {tr("Я разрешил доступ")}
            </button>
          </div>
        )}
        {status?.lastfm && (
          <label>
            <input
              type="checkbox"
              checked={s.lastfm}
              onChange={(e) => s.set({ lastfm: e.target.checked })}
            />
            {tr("Отправлять прослушивания в Last.fm")}
          </label>
        )}
      </div>
      <div className="integration-card">
        <h3>Discord Rich Presence</h3>
        {desktopIntegrations()?.presence ? (
          <>
            <p>
              {tr(
                "Создай своё приложение Discord и вставь Application ID. Discord должен быть запущен на компьютере.",
              )}
            </p>
            <a
              href="https://discord.com/developers/applications"
              target="_blank"
              rel="noreferrer"
            >
              Discord Developer Portal
            </a>
            <label className="field">
              Application ID
              <input
                value={s.clientId}
                inputMode="numeric"
                onChange={(e) =>
                  s.set({
                    clientId: e.target.value.replace(/\D/g, "").slice(0, 22),
                  })
                }
              />
            </label>
            <label>
              <input
                type="checkbox"
                disabled={!/^\d{17,22}$/.test(s.clientId)}
                checked={s.discord}
                onChange={(e) => s.set({ discord: e.target.checked })}
              />
              {tr("Показывать музыку в Discord")}
            </label>
            <label className="field">
              {tr("Что отображать")}
              <select
                value={s.mode}
                onChange={(e) =>
                  s.set({ mode: e.target.value as typeof s.mode })
                }
              >
                <option value="track">{tr("Трек")}</option>
                <option value="artist">{tr("Только исполнителя")}</option>
                <option value="activity">{tr("Только активность")}</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={s.lyrics}
                onChange={(e) => s.set({ lyrics: e.target.checked })}
              />
              {tr("Строка текста в статусе")}
            </label>
            <label>
              <input
                type="checkbox"
                checked={s.hidePaused}
                onChange={(e) => s.set({ hidePaused: e.target.checked })}
              />
              {tr("Скрывать на паузе")}
            </label>
          </>
        ) : (
          <p>{tr("Discord доступен в приложении для компьютера.")}</p>
        )}
      </div>
      <p>
        {tr("В очереди отправки")}: {pending}
      </p>
      <button className="secondary-button" onClick={() => void flushListens()}>
        {tr("Повторить отправку")}
      </button>
      <div className="button-row">
        {(["listenbrainz", "lastfm"] as const).map((provider) => (
          <button
            key={provider}
            disabled={busy || !status?.[provider]}
            onClick={() =>
              void work(async () => {
                setStatus(
                  await integrationApi<Status>(
                    "",
                    { disconnect: provider },
                    "PUT",
                  ),
                );
                s.set({ [provider]: false });
                const pending = await db.scrobbles
                  .where("provider")
                  .equals(provider)
                  .primaryKeys();
                await db.scrobbles.bulkDelete(pending);
              })
            }
          >
            {tr("Отключить")} {provider}
          </button>
        ))}
      </div>
      {(error || s.error) && <p role="alert">{error || s.error}</p>}
    </section>
  );
}

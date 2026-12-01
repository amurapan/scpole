import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Server,
  Check,
  RefreshCw,
  Download,
  Upload,
  Shield,
  Sun,
  Moon,
  Eye,
  EyeOff,
  HardDrive,
  ExternalLink,
} from "lucide-react";
import { useSettings, EQ_FREQUENCIES, EQ_PRESETS } from "../core/settings";
import { applyEqualizer, isNative, setSleep, usePlayer } from "../core/player";
import { checkServer, syncLibrary } from "../core/api";
import { exportBackup, restoreBackup } from "../core/backup";
import { db } from "../core/db";
import { notify, report, task } from "../core/ui";
import { Spinner } from "./common";
import { DesktopNetwork } from "./DesktopNetwork";
import { validateServerAddress } from "../core/network";
export function Equalizer() {
  const s = useSettings();
  return (
    <div className="eq-content">
      <div className="setting-row">
        <div>
          <strong>Эквалайзер</strong>
          <p>
            {isNative
              ? "Системный аудиодвижок использует настройки звука устройства."
              : "10 полос. Настрой звук под свои наушники."}
          </p>
        </div>
        <input
          aria-label="Включить эквалайзер"
          type="checkbox"
          className="switch"
          checked={s.eqEnabled && !isNative}
          disabled={isNative}
          onChange={(e) => {
            s.set({ eqEnabled: e.target.checked });
            task(applyEqualizer);
          }}
        />
      </div>
      <div className="preset-buttons">
        {Object.entries(EQ_PRESETS).map(([name, eq]) => (
          <button
            key={name}
            disabled={isNative}
            className={`chip ${JSON.stringify(s.eq) === JSON.stringify(eq) ? "active" : ""}`}
            onClick={() => {
              s.set({ eq, eqEnabled: true });
              task(applyEqualizer);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="eq-bands">
        {EQ_FREQUENCIES.map((frequency, i) => (
          <label key={frequency}>
            <span>
              {s.eq[i] > 0 ? "+" : ""}
              {s.eq[i]}
            </span>
            <input
              aria-label={`${frequency} Гц`}
              type="range"
              min="-12"
              max="12"
              step="1"
              value={s.eq[i]}
              disabled={isNative}
              onChange={(e) => {
                const eq = [...s.eq];
                eq[i] = Number(e.target.value);
                s.set({ eq, eqEnabled: true });
                task(applyEqualizer);
              }}
            />
            <small>
              {frequency >= 1000 ? frequency / 1000 + "k" : frequency}
            </small>
          </label>
        ))}
      </div>
      <p className="subtle">
        При усилении частот громкость автоматически уменьшается, чтобы избежать
        перегрузки.
      </p>
    </div>
  );
}
export function Settings() {
  const s = useSettings();
  const player = usePlayer();
  const [url, setUrl] = useState(s.serverUrl);
  const [token, setToken] = useState(s.token);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState<{
    providers: boolean;
    ffmpeg: boolean;
  } | null>(null);
  const [includeAudio, setIncludeAudio] = useState(false);
  const size = useLiveQuery(async () => {
    let total = 0;
    await db.media.each((m) => {
      total += m.blob.size;
    });
    return total;
  }, []);
  const work = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      report(e);
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="settings-page">
      <div className="page-title">
        <span className="eyebrow">ПО-ТВОЕМУ</span>
        <h1>Настройки</h1>
        <p>Твоя музыка. Твои устройства. Твой звук.</p>
      </div>
      <section className="settings-card">
        <div className="card-heading">
          <Server />
          <div>
            <h2>Синхронизация между устройствами</h2>
            <p>
              Необязательно. Для поиска и прослушивания в приложении настройка
              не нужна.
            </p>
          </div>
          <span className={`status-dot ${status ? "connected" : ""}`} />
        </div>
        <details className="help-details">
          <summary>Настроить синхронизацию библиотеки</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              work("Проверяем подключение…", async () => {
                const clean = validateServerAddress(url);
                const old = { serverUrl: s.serverUrl, token: s.token };
                s.set({ serverUrl: clean, token: token.trim() });
                try {
                  const result = await checkServer();
                  setStatus(result);
                  const oldServer = old.serverUrl.replace(/\/$/, "");
                  if (oldServer !== clean || old.token !== token.trim()) {
                    const media = await db.media.toArray();
                    await db.media.bulkPut(
                      media.map((m) => ({ ...m, uploaded: false })),
                    );
                    s.set({ lastSync: 0 });
                  }
                  notify(
                    result.providers && result.ffmpeg
                      ? "Сервер подключён. Все источники готовы."
                      : "Сервер подключён. Для поиска и аудио установи yt-dlp и ffmpeg.",
                  );
                } catch (e) {
                  s.set(old);
                  setStatus(null);
                  throw e;
                }
              });
            }}
          >
            <label className="field">
              Адрес сервера
              <input
                type="url"
                placeholder="https://music.example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
                autoComplete="url"
              />
            </label>
            <label className="field">
              Ключ доступа
              <div className="secret-input">
                <input
                  type={show ? "text" : "password"}
                  placeholder="Ключ из файла access-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                  minLength={24}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={show ? "Скрыть ключ" : "Показать ключ"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            <div className="button-row">
              <button
                className="primary-button"
                disabled={!!busy}
                type="submit"
              >
                <Check size={17} />
                Сохранить и проверить
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={!!busy || !s.serverUrl}
                onClick={() =>
                  work("Синхронизация…", () =>
                    syncLibrary(setBusy).then(() =>
                      notify("Библиотека синхронизирована"),
                    ),
                  )
                }
              >
                <RefreshCw size={16} />
                Синхронизировать
              </button>
            </div>
          </form>
          {busy && <Spinner label={busy} />}
          <p className="subtle">
            {s.lastSync
              ? `Последняя синхронизация: ${new Date(s.lastSync).toLocaleString("ru")}`
              : "Подключи один сервер на всех устройствах, чтобы переносить библиотеку."}
          </p>
          <label className="check-label">
            <input
              type="checkbox"
              checked={s.autoSync}
              onChange={(e) => s.set({ autoSync: e.target.checked })}
            />
            Автоматическая синхронизация
          </label>
          <p className="subtle">
            При открытии и каждые две минуты, пока приложение на экране.
            Передаются также импортированные аудиофайлы.
          </p>
          {s.syncError && (
            <p role="status" className="subtle">
              Синхронизация: {s.syncError}. Следующая попытка — автоматически
              или кнопкой выше.
            </p>
          )}
          {status && (
            <div className="connection-checks">
              <span className="badge">
                <Check size={12} />
                Библиотека
              </span>
              <span className={`badge ${!status.providers ? "warning" : ""}`}>
                yt-dlp: {status.providers ? "готов" : "не установлен"}
              </span>
              <span className={`badge ${!status.ffmpeg ? "warning" : ""}`}>
                ffmpeg: {status.ffmpeg ? "готов" : "не установлен"}
              </span>
            </div>
          )}
          <details className="help-details">
            <summary>Как подключить другие устройства</summary>
            <p>
              Запусти сервер Поля на постоянно доступном компьютере или VPS. Для
              доступа через интернет нужен HTTPS; дома можно подключиться по
              Wi-Fi. Введи один и тот же адрес и ключ на всех устройствах и
              нажми «Синхронизировать».
            </p>
            <p>
              Десктопное приложение запускает личный сервер на этом компьютере
              автоматически. Его адрес 127.0.0.1 доступен только здесь.
              Инструкция по удалённому доступу и Docker находится в README
              проекта. Для подключения по Wi-Fi включи доступ в разделе ниже.
            </p>
            <p>
              YouTube и SoundCloud подключаются через неофициальный адаптер
              yt-dlp. Приватные, защищённые и регионально недоступные треки
              могут не воспроизводиться. Обработчик встроен в приложение;
              обновляй Поле для получения исправлений источников.
            </p>
          </details>
        </details>
      </section>
      <DesktopNetwork />
      <section className="settings-card">
        <div className="card-heading">
          <HardDrive />
          <div>
            <h2>Библиотека и резервные копии</h2>
            <p>
              На этом устройстве: {((size || 0) / 1024 / 1024).toFixed(1)} МБ
              аудио.
            </p>
          </div>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={includeAudio}
            onChange={(e) => setIncludeAudio(e.target.checked)}
          />
          Включить аудиофайлы в резервную копию
        </label>
        <div className="button-row">
          <button
            className="secondary-button"
            disabled={!!busy}
            onClick={() =>
              work("Создаём архив…", () => exportBackup(includeAudio))
            }
          >
            <Download size={17} />
            Экспорт ZIP
          </button>
          <label
            className={`secondary-button file-button ${busy ? "disabled" : ""}`}
          >
            <Upload size={17} />
            Восстановить
            <input
              type="file"
              accept=".zip,application/zip"
              disabled={!!busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  work("Восстанавливаем…", async () => {
                    const count = await restoreBackup(f);
                    notify(`Восстановлено треков: ${count}`);
                  });
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <p className="subtle">
          Восстановление объединяет библиотеки. Ключ сервера не включается в
          архив. Аудио хранится локально; резервная копия защищает от очистки
          данных приложения.
        </p>
      </section>
      <section className="settings-card">
        <Equalizer />
      </section>
      <section className="settings-card">
        <h2>Комфорт</h2>
        <div className="setting-row">
          <div>
            <strong>Оформление</strong>
            <p>Под настроение и время суток.</p>
          </div>
          <div className="segmented">
            <button
              className={s.theme === "dark" ? "active" : ""}
              aria-label="Тёмная тема"
              onClick={() => s.set({ theme: "dark" })}
            >
              <Moon size={17} />
            </button>
            <button
              className={s.theme === "light" ? "active" : ""}
              aria-label="Светлая тема"
              onClick={() => s.set({ theme: "light" })}
            >
              <Sun size={17} />
            </button>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Таймер сна</strong>
            <p>
              {player.sleepAt
                ? `Остановится в ${new Date(player.sleepAt).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })}`
                : "Музыка остановится сама."}
            </p>
          </div>
          <select
            aria-label="Таймер сна"
            value={
              player.sleepAt
                ? String(Math.round((player.sleepAt - Date.now()) / 60000))
                : "0"
            }
            onChange={(e) => setSleep(Number(e.target.value))}
          >
            <option value="0">Выключен</option>
            {[15, 30, 45, 60, 90].map((n) => (
              <option value={n} key={n}>
                {n} мин
              </option>
            ))}
          </select>
        </div>
        <details className="help-details">
          <summary>Горячие клавиши</summary>
          <p>
            <kbd>Пробел</kbd> Пауза / воспроизведение
            <br />
            <kbd>←</kbd> / <kbd>→</kbd> Назад / вперёд на 10 секунд
            <br />
            <kbd>Ctrl + →</kbd> Следующий трек
            <br />
            <kbd>/</kbd> Поиск
            <br />
            <kbd>Esc</kbd> Закрыть окно
          </p>
        </details>
      </section>
      <section className="settings-card">
        <div className="card-heading">
          <Sun />
          <div>
            <h2>Цвет твоего Поля</h2>
            <p>
              Material You: цвета обоев на Android 12+ или палитра на твой вкус.
            </p>
          </div>
        </div>
        <div className="palette-options">
          {(
            [
              { id: "system", name: "Цвета устройства" },
              { id: "lavender", name: "Лаванда" },
              { id: "mint", name: "Мята" },
              { id: "peach", name: "Персик" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              aria-pressed={s.colorTheme === p.id}
              className={`palette-choice palette-${p.id}`}
              onClick={() => s.set({ colorTheme: p.id })}
            >
              <span />
              {p.name}
            </button>
          ))}
        </div>
      </section>
      <div className="privacy-note">
        <Shield size={20} />
        <p>
          <strong>Твоё пространство остаётся твоим.</strong>
          <br />
          Без рекламы и встроенной аналитики. Данные отправляются только
          выбранному музыкальному источнику. При включённой синхронизации данные
          также передаются на подключённое устройство. Обложки внешних треков
          загружаются с серверов источника.
        </p>
      </div>
      <p className="version">
        ПОЛЕ · 1.3.0{" "}
        <a
          href="https://github.com/amurapan/scpole/blob/main/THIRD-PARTY.md"
          target="_blank"
          rel="noreferrer"
        >
          Исходники и лицензии <ExternalLink size={12} />
        </a>
      </p>
    </div>
  );
}

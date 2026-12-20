import { Appearance } from "./Appearance";
import { Integrations } from "./Integrations";
import { SoundEffects } from "./SoundEffects";
import { usePlaybackView } from "../core/playback-view";
import { AudioProfiles } from "./AudioProfiles";
import { DeviceHandoff } from "./DeviceHandoff";
import { localizeError, tr, getLocale } from "../core/i18n";
import { LanguageSelect } from "./LanguageSelect";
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
  Languages,
  SlidersHorizontal,
  Palette,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useSettings, EQ_FREQUENCIES, EQ_PRESETS } from "../core/settings";
import { applyEqualizer, isNative, setSleep } from "../core/player";
import { checkServer, syncLibrary } from "../core/api";
import { exportBackup, restoreBackup } from "../core/backup";
import { db } from "../core/db";
import { notify, report, task } from "../core/ui";
import { Spinner } from "./common";
import { DesktopNetwork } from "./DesktopNetwork";
import { validateServerAddress } from "../core/network";
import { useBackHandler } from "../core/back-navigation";
import { version as appVersion } from "../../package.json";
export function Equalizer() {
  const s = useSettings();
  return (
    <div className="eq-content">
      <div className="setting-row">
        <div>
          <strong>{tr("Эквалайзер")}</strong>
          <p>
            {isNative
              ? tr(
                  "10 полос в системном плеере, включая фоновое воспроизведение.",
                )
              : tr("10 полос. Настрой звук под свои наушники.")}
          </p>
        </div>
        <input
          aria-label={tr("Включить эквалайзер")}
          type="checkbox"
          className="switch"
          checked={s.eqEnabled}
          onChange={(e) => {
            s.set({ eqEnabled: e.target.checked });
            task(applyEqualizer);
          }}
        />
      </div>
      <label>
        <input
          type="checkbox"
          checked={s.normalize}
          onChange={(e) => {
            s.set({ normalize: e.target.checked });
            task(applyEqualizer);
          }}
        />
        {tr("Выравнивать громкость")}
      </label>
      <label>
        {tr("Плавный переход")}: {s.crossfade} {tr("сек")}
        <input
          type="range"
          min="0"
          max="12"
          step="1"
          value={s.crossfade}
          onChange={(e) => {
            s.set({ crossfade: Number(e.target.value) });
            task(applyEqualizer);
          }}
        />
      </label>
      <p>
        {tr(
          "0 — без наложения. Переход начинается, когда следующий трек подготовлен.",
        )}
      </p>
      <AudioProfiles />
      <SoundEffects />
      <div className="preset-buttons">
        {Object.entries(EQ_PRESETS).map(([name, eq]) => (
          <button
            key={name}
            className={`chip ${JSON.stringify(s.eq) === JSON.stringify(eq) ? "active" : ""}`}
            onClick={() => {
              s.set({ eq, eqEnabled: true });
              task(applyEqualizer);
            }}
          >
            {tr(name)}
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
              aria-label={tr("{0} Гц", { "0": frequency })}
              type="range"
              min="-12"
              max="12"
              step="1"
              value={s.eq[i]}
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
        {tr(
          "При усилении частот громкость автоматически уменьшается, чтобы избежать перегрузки.",
        )}
      </p>
    </div>
  );
}
export function Settings() {
  const s = useSettings();
  const player = usePlaybackView();
  const [section, setSection] = useState("");
  const sections = [
    { id: "appearance", label: tr("Оформление и язык"), icon: Palette },
    { id: "playback", label: tr("Звук"), icon: SlidersHorizontal },
    { id: "storage", label: tr("Загрузки"), icon: HardDrive },
    { id: "devices", label: tr("Устройства"), icon: Server },
    { id: "integrations", label: tr("Интеграции"), icon: ExternalLink },
    { id: "advanced", label: tr("Дополнительно"), icon: Shield },
  ];
  const selectSection = (value: string) => {
    setSection(value);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  useBackHandler(() => selectSection(""), !!section);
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
      {section && (
        <button
          className="text-button settings-back"
          onClick={() => selectSection("")}
        >
          <ChevronLeft size={18} />
          {tr("Настройки")}
        </button>
      )}
      <div className="page-title">
        <h1>
          {sections.find((s) => s.id === section)?.label || tr("Настройки")}
        </h1>
      </div>
      <div
        hidden={!!section}
        className="settings-nav"
        role="tablist"
        aria-label={tr("Разделы настроек")}
      >
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            role="tab"
            aria-selected={section === id}
            key={id}
            onClick={() => selectSection(id)}
          >
            <Icon size={19} />
            <span>{label}</span>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
      {section === "appearance" && (
        <section className="settings-card language-card">
          <div className="setting-row">
            <div className="card-heading">
              <Languages />
              <div>
                <h2>{tr("Язык приложения")}</h2>
                <p>{tr("Выбери язык, на котором тебе удобно.")}</p>
              </div>
            </div>
            <LanguageSelect />
          </div>
        </section>
      )}
      {section === "appearance" && <Appearance />}
      {section === "integrations" && <Integrations />}
      {section === "devices" && (
        <section className="settings-card">
          <div className="card-heading">
            <Server />
            <div>
              <h2>{tr("Синхронизация между устройствами")}</h2>
              <p>
                {tr(
                  "Необязательно. Для поиска и прослушивания в приложении настройка не нужна.",
                )}
              </p>
            </div>
            <span className={`status-dot ${status ? "connected" : ""}`} />
          </div>
          <details className="help-details">
            <summary>{tr("Настроить синхронизацию библиотеки")}</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                work(tr("Проверяем подключение\u2026"), async () => {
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
                        ? tr("Сервер подключён. Все источники готовы.")
                        : tr(
                            "Сервер подключён. Для поиска и аудио установи yt-dlp и ffmpeg.",
                          ),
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
                {tr("Адрес сервера")}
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
                {tr("Ключ доступа")}
                <div className="secret-input">
                  <input
                    type={show ? "text" : "password"}
                    placeholder={tr("Ключ из файла access-token")}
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
                    aria-label={show ? tr("Скрыть ключ") : tr("Показать ключ")}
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
                  {tr("Сохранить и проверить")}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={!!busy || !s.serverUrl}
                  onClick={() =>
                    work(tr("Синхронизация\u2026"), () =>
                      syncLibrary(setBusy).then(() =>
                        notify(tr("Библиотека синхронизирована")),
                      ),
                    )
                  }
                >
                  <RefreshCw size={16} />
                  {tr("Синхронизировать")}
                </button>
              </div>
            </form>
            {busy && <Spinner label={busy} />}
            <p className="subtle">
              {s.lastSync
                ? tr("Последняя синхронизация: {0}", {
                    "0": new Date(s.lastSync).toLocaleString(getLocale()),
                  })
                : tr(
                    "Подключи один сервер на всех устройствах, чтобы переносить библиотеку.",
                  )}
            </p>
            <label className="check-label">
              <input
                type="checkbox"
                checked={s.autoSync}
                onChange={(e) => s.set({ autoSync: e.target.checked })}
              />
              {tr("Автоматическая синхронизация")}
            </label>
            <p className="subtle">
              {tr(
                "При открытии и каждые две минуты, пока приложение на экране. Передаются также импортированные аудиофайлы.",
              )}
            </p>
            {s.syncError && (
              <p role="status" className="subtle">
                {tr("Синхронизация: ")}
                {localizeError(s.syncError)}
                {tr(
                  ". Следующая попытка \u2014 автоматически или кнопкой выше.",
                )}
              </p>
            )}
            {status && (
              <div className="connection-checks">
                <span className="badge">
                  <Check size={12} />
                  {tr("Библиотека")}
                </span>
                <span className={`badge ${!status.providers ? "warning" : ""}`}>
                  yt-dlp: {status.providers ? tr("готов") : tr("не установлен")}
                </span>
                <span className={`badge ${!status.ffmpeg ? "warning" : ""}`}>
                  ffmpeg: {status.ffmpeg ? tr("готов") : tr("не установлен")}
                </span>
              </div>
            )}
            <details className="help-details">
              <summary>{tr("Как подключить другие устройства")}</summary>
              <p>
                {tr(
                  "Запусти сервер Поля на постоянно доступном компьютере или VPS. Для доступа через интернет нужен HTTPS; дома можно подключиться по Wi-Fi. Введи один и тот же адрес и ключ на всех устройствах и нажми \u00ABСинхронизировать\u00BB.",
                )}
              </p>
              <p>
                {tr(
                  "Десктопное приложение запускает личный сервер на этом компьютере автоматически. Его адрес 127.0.0.1 доступен только здесь. Инструкция по удалённому доступу и Docker находится в README проекта. Для подключения по Wi-Fi включи доступ в разделе ниже.",
                )}
              </p>
              <p>
                {tr(
                  "YouTube и SoundCloud подключаются через неофициальный адаптер yt-dlp. Приватные, защищённые и регионально недоступные треки могут не воспроизводиться. Обработчик встроен в приложение; обновляй Поле для получения исправлений источников.",
                )}
              </p>
            </details>
          </details>
        </section>
      )}
      {section === "devices" && (
        <>
          <DesktopNetwork />
          <DeviceHandoff />
        </>
      )}
      {section === "storage" && (
        <section className="settings-card">
          <div className="card-heading">
            <HardDrive />
            <div>
              <h2>{tr("Библиотека и резервные копии")}</h2>
              <p>
                {tr("На этом устройстве: ")}
                {((size || 0) / 1024 / 1024).toFixed(1)}
                {tr(" МБ аудио.")}
              </p>
            </div>
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={includeAudio}
              onChange={(e) => setIncludeAudio(e.target.checked)}
            />
            {tr("Включить аудиофайлы в резервную копию")}
          </label>
          <div className="button-row">
            <button
              className="secondary-button"
              disabled={!!busy}
              onClick={() =>
                work(tr("Создаём архив\u2026"), () =>
                  exportBackup(includeAudio),
                )
              }
            >
              <Download size={17} />
              {tr("Экспорт ZIP")}
            </button>
            <label
              className={`secondary-button file-button ${busy ? "disabled" : ""}`}
            >
              <Upload size={17} />
              {tr("Восстановить")}
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={!!busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f)
                    work(tr("Восстанавливаем\u2026"), async () => {
                      const count = await restoreBackup(f);
                      notify(tr("Восстановлено треков: {0}", { "0": count }));
                    });
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <p className="subtle">
            {tr(
              "Восстановление объединяет библиотеки. Ключ сервера не включается в архив. Аудио хранится локально; резервная копия защищает от очистки данных приложения.",
            )}
          </p>
        </section>
      )}
      {section === "playback" && (
        <section className="settings-card">
          <Equalizer />
        </section>
      )}
      {section === "playback" && (
        <section className="settings-card">
          <h2>{tr("Воспроизведение")}</h2>
          <div className="setting-row">
            <div>
              <strong>{tr("Таймер сна")}</strong>
              <p>
                {player.sleepAt
                  ? tr("Остановится в {0}", {
                      "0": new Date(player.sleepAt).toLocaleTimeString(
                        getLocale(),
                        { hour: "2-digit", minute: "2-digit" },
                      ),
                    })
                  : tr("Музыка остановится сама.")}
              </p>
            </div>
            <select
              aria-label={tr("Таймер сна")}
              value={
                useSettings.getState().sleepEnd
                  ? "-1"
                  : player.sleepAt
                    ? String(Math.round((player.sleepAt - Date.now()) / 60000))
                    : "0"
              }
              onChange={(e) => setSleep(Number(e.target.value))}
            >
              <option value="0">{tr("Выключен")}</option>
              <option value="-1">{tr("В конце трека")}</option>
              {[15, 30, 45, 60, 90].map((n) => (
                <option value={n} key={n}>
                  {n}
                  {tr(" мин")}
                </option>
              ))}
            </select>
          </div>
          <details className="help-details">
            <summary>{tr("Горячие клавиши")}</summary>
            <p>
              <kbd>{tr("Пробел")}</kbd>
              {tr(" Пауза / воспроизведение")}
              <br />
              <kbd>←</kbd> / <kbd>→</kbd>
              {tr(" Назад / вперёд на 10 секунд")}
              <br />
              <kbd>Ctrl + →</kbd>
              {tr(" Следующий трек")}
              <br />
              <kbd>/</kbd>
              {tr(" Поиск")}
              <br />
              <kbd>Esc</kbd>
              {tr(" Закрыть окно")}
            </p>
          </details>
        </section>
      )}
      {section === "appearance" && (
        <section className="settings-card">
          <div className="setting-row">
            <div>
              <strong>{tr("Оформление")}</strong>
              <p>{tr("Под настроение и время суток.")}</p>
            </div>
            <div className="segmented">
              <button
                className={s.theme === "dark" ? "active" : ""}
                aria-label={tr("Тёмная тема")}
                onClick={() => s.set({ theme: "dark", themePreset: "field" })}
              >
                <Moon size={17} />
              </button>
              <button
                className={s.theme === "light" ? "active" : ""}
                aria-label={tr("Светлая тема")}
                onClick={() => s.set({ theme: "light", themePreset: "field" })}
              >
                <Sun size={17} />
              </button>
            </div>
          </div>
          <div className="card-heading">
            <Sun />
            <div>
              <h2>{tr("Цвет твоего Поля")}</h2>
              <p>
                {tr(
                  "Material You: цвета обоев на Android 12+ или палитра на твой вкус.",
                )}
              </p>
            </div>
          </div>
          <div className="palette-options">
            {(
              [
                { id: "system", name: tr("Цвета устройства") },
                { id: "lavender", name: tr("Лаванда") },
                { id: "mint", name: tr("Мята") },
                { id: "peach", name: tr("Персик") },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                aria-pressed={s.colorTheme === p.id}
                className={`palette-choice palette-${p.id}`}
                onClick={() =>
                  s.set({ colorTheme: p.id, themePreset: "field", accent: "" })
                }
              >
                <span />
                {p.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {section === "advanced" && (
        <div className="privacy-note">
          <Shield size={20} />
          <p>
            <strong>{tr("Твоё пространство остаётся твоим.")}</strong>
            <br />
            {tr(
              "Без рекламы и встроенной аналитики. Данные отправляются только выбранному музыкальному источнику. При включённой синхронизации данные также передаются на подключённое устройство. Обложки внешних треков загружаются с серверов источника.",
            )}
          </p>
        </div>
      )}
      <p className="version">
        Pole · {appVersion}{" "}
        <a
          href="https://github.com/amurapan/scpole/blob/main/THIRD-PARTY.md"
          target="_blank"
          rel="noreferrer"
        >
          {tr("Исходники и лицензии ")}
          <ExternalLink size={12} />
        </a>
      </p>
    </div>
  );
}

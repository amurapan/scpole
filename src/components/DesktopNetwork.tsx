import { useEffect, useState } from "react";
import { Copy, Wifi } from "lucide-react";
import { task, notify } from "../core/ui";
type NetworkStatus = { enabled: boolean; urls: string[] };
export function DesktopNetwork() {
  const desktop = (
    window as unknown as {
      poleDesktop?: {
        network: (enabled?: boolean) => Promise<NetworkStatus>;
        bootstrap: () => Promise<{ token: string }>;
      };
    }
  ).poleDesktop;
  const [status, setStatus] = useState<NetworkStatus>({
    enabled: false,
    urls: [],
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (desktop) task(async () => setStatus(await desktop.network()));
  }, []);
  if (!desktop) return null;
  return (
    <section className="settings-card">
      <div className="card-heading">
        <Wifi />
        <div>
          <h2>Телефон по Wi-Fi</h2>
          <p>Android подключается к этому компьютеру без отдельного VPS.</p>
        </div>
      </div>
      <label className="check-label">
        <input
          type="checkbox"
          checked={status.enabled}
          disabled={busy}
          onChange={(e) => {
            const enabled = e.target.checked;
            setBusy(true);
            task(async () => {
              try {
                setStatus(await desktop.network(enabled));
              } finally {
                setBusy(false);
              }
            });
          }}
        />
        Разрешить подключение телефона
      </label>
      <p className="subtle">
        Оба устройства должны быть в одной доверенной сети, компьютер и Поле —
        включены. Локальное соединение HTTP не шифруется; для доступа через
        интернет используй HTTPS.
      </p>
      {status.enabled && (
        <>
          <ol>
            {status.urls.map((url) => (
              <li key={url}>
                <code>{url}</code>
              </li>
            ))}
          </ol>
          {!status.urls.length && (
            <p>
              Локальный IPv4-адрес не найден. Подключи компьютер к Wi-Fi и
              включи доступ снова.
            </p>
          )}
          <button
            className="secondary-button"
            onClick={() =>
              task(async () => {
                const { token } = await desktop.bootstrap();
                await navigator.clipboard.writeText(token);
                notify("Ключ подключения скопирован");
              })
            }
          >
            <Copy size={16} />
            Скопировать ключ для телефона
          </button>
          <p className="subtle">
            В настройках Android введи один из адресов выше и этот ключ. Если
            соединение не проходит, разреши входящий TCP 47833 в брандмауэре для
            домашней сети.
          </p>
        </>
      )}
    </section>
  );
}

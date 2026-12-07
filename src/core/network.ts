import { tr } from "./i18n";
export function isPrivateIPv4(host: string): boolean {
  const p = host.split(".");
  if (p.length !== 4 || p.some((n) => !/^\d{1,3}$/.test(n) || Number(n) > 255))
    return false;
  const [a, b] = p.map(Number);
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 127 ||
    (a === 169 && b === 254)
  );
}
export function validateServerAddress(raw: string) {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error(tr("Введи полный адрес сервера"));
  }
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    (u.pathname !== "/" && u.pathname !== "")
  )
    throw new Error(tr("Нужен адрес HTTP(S) без пути, пароля и параметров"));
  if (
    u.protocol === "http:" &&
    u.hostname !== "localhost" &&
    !isPrivateIPv4(u.hostname)
  )
    throw new Error(
      tr(
        "Для интернета нужен HTTPS. HTTP разрешён только для IP в своей локальной сети.",
      ),
    );
  return u.origin;
}

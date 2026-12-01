import { networkInterfaces } from "node:os";
export function privateIPv4(address) {
  const p = address.split(".");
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
export function createNetworkHost(
  app,
  { port = 47833, host = "0.0.0.0" } = {},
) {
  let listener;
  let changing = Promise.resolve();
  const status = () => ({
    enabled: !!listener,
    urls: listener
      ? Object.values(networkInterfaces())
          .flat()
          .filter(
            (i) =>
              i && i.family === "IPv4" && !i.internal && privateIPv4(i.address),
          )
          .map((i) => `http://${i.address}:${listener.address().port}`)
      : [],
  });
  const setEnabled = (enabled) => {
    changing = changing
      .catch(() => {})
      .then(async () => {
        if (enabled && !listener)
          await new Promise((resolve, reject) => {
            const next = app.listen(port, host, () => {
              listener = next;
              resolve();
            });
            next.once("error", reject);
          });
        if (!enabled && listener) {
          const old = listener;
          listener = undefined;
          old.closeAllConnections();
          await new Promise((resolve, reject) =>
            old.close((e) => (e ? reject(e) : resolve())),
          );
        }
        return status();
      });
    return changing;
  };
  return { status, setEnabled };
}

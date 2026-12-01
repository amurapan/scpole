import { createApp } from "./app.mjs";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
const directory = resolve(process.env.POLE_DATA_DIR || ".data");
await mkdir(directory, { recursive: true });
const tokenPath = join(directory, "access-token");
let token = process.env.POLE_TOKEN;
if (!token) {
  try {
    token = (await readFile(tokenPath, "utf8")).trim();
  } catch {
    token = randomBytes(32).toString("hex");
    await writeFile(tokenPath, token, { mode: 0o600 });
  }
}
const app = await createApp({
  directory,
  token,
  origins: (process.env.POLE_ORIGINS || "").split(",").filter(Boolean),
  staticDir: resolve("dist"),
  maxCacheBytes: Number(process.env.POLE_CACHE_GB || 10) * 1024 ** 3,
});
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 47832);
const server = app.listen(port, host, () =>
  console.log(
    `Поле: http://${host}:${port}\nКлюч подключения: файл ${tokenPath}\nДля телефона настрой HTTPS и POLE_ORIGINS. Инструкция: README.md`,
  ),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => server.close(() => process.exit(0)));

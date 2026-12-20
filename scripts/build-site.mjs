import { build } from "vite";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

// Keep the desktop/Android build untouched. Only generated static assets are deployed.
const directory = path.resolve(".vercel/site-build");
const output = path.resolve(".vercel/output");
const published = path.join(output, "static");
process.env.VITE_APP_URL = "/app/";
await build({ build: { outDir: directory, emptyOutDir: true } });
await mkdir(path.join(directory, "legal"), { recursive: true });
await cp("licenses", path.join(directory, "legal"), { recursive: true });
for (const name of ["LICENSE", "THIRD-PARTY.md"])
  await cp(name, path.join(directory, "legal", name));
const worker = spawnSync(
  process.execPath,
  ["scripts/service-worker.mjs", directory],
  { stdio: "inherit" },
);
if (worker.error) throw worker.error;
if (worker.status !== 0) throw new Error("Service worker build failed");
await rm(output, { recursive: true, force: true });
await mkdir(published, { recursive: true });
await cp(directory, path.join(published, "app"), { recursive: true });
await cp(
  path.join(directory, "site/index.html"),
  path.join(published, "index.html"),
);
for (const name of ["assets", "icon.svg", "icon.png", "legal"])
  await cp(path.join(directory, name), path.join(published, name), {
    recursive: true,
  });
await writeFile(
  path.join(output, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        {
          src: "/(.*)",
          headers: {
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin-when-cross-origin",
          },
          continue: true,
        },
        {
          src: "/(?:app/)?assets/(.*)",
          headers: { "Cache-Control": "public, max-age=31536000, immutable" },
          continue: true,
        },
        {
          src: "/app/sw.js",
          headers: { "Cache-Control": "no-cache" },
          continue: true,
        },
        { src: "/app", status: 308, headers: { Location: "/app/" } },
        { src: "/site/?", status: 308, headers: { Location: "/" } },
        { src: "/", dest: "/index.html" },
        { src: "/app/", dest: "/app/index.html" },
        { handle: "filesystem" },
      ],
    },
    null,
    2,
  ) + "\n",
);
const entry = await readFile(path.join(published, "index.html"), "utf8");
if (!entry.includes('id="site-root"')) throw new Error("Site entry is missing");
console.log("Vercel output ready: website at /, web player at /app/");

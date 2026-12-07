import { cp, mkdir } from "node:fs/promises";
// Keep notices with the renderer too: Capacitor packages dist, not npm files.
await mkdir("dist/legal", { recursive: true });
await cp("licenses", "dist/legal", { recursive: true });
for (const file of ["LICENSE", "THIRD-PARTY.md"])
  await cp(file, `dist/legal/${file}`);

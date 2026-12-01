import { createApp } from "../../server/app.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const directory = await mkdtemp(join(tmpdir(), "pole-e2e-"));
const app = await createApp({
  directory,
  token: "pole-test-key-with-at-least-24-characters",
  providerApi: {
    capabilities: async () => ({ providers: false, ffmpeg: false }),
  },
});
const server = app.listen(47839, "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await rm(directory, { recursive: true, force: true });
      process.exit(0);
    }),
  );

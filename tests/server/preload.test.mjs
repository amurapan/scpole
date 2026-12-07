import { expect, test, vi } from "vitest";
import { EventEmitter } from "node:events";
const fake = vi.hoisted(() => ({ children: [] }));
vi.mock("node:child_process", () => ({
  spawn: vi.fn(() => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = vi.fn(() => {
      queueMicrotask(() => child.emit("close", 137));
      return true;
    });
    fake.children.push(child);
    return child;
  }),
}));
import { stream, canonicalUrl } from "../../server/provider.mjs";
const track = (id) => {
  const sourceUrl = `https://www.youtube.com/watch?v=${id}`;
  return { ...canonicalUrl(sourceUrl), sourceUrl };
};
function complete(child) {
  child.stdout.emit(
    "data",
    Buffer.from(
      JSON.stringify({
        url: "https://audio.example.test/song",
        protocol: "https",
      }),
    ),
  );
  child.emit("close", 0);
}
test("a playback click cancels a different speculative extractor and completes its own request", async () => {
  const previous = stream(track("preload0001"), { background: true });
  const rejection = expect(previous).rejects.toThrow("Preparation cancelled");
  const clicked = stream(track("playing0001"));
  expect(fake.children[0].kill).toHaveBeenCalledWith("SIGKILL");
  expect(fake.children[1].kill).not.toHaveBeenCalled();
  complete(fake.children[1]);
  await rejection;
  expect((await clicked).url).toBe("https://audio.example.test/song");
});
test("clicking the track already being prepared shares its extraction", async () => {
  const count = fake.children.length;
  const preparing = stream(track("selected001"), { background: true });
  const clicked = stream(track("selected001"));
  expect(fake.children.length).toBe(count + 1);
  const child = fake.children.at(-1);
  expect(child.kill).not.toHaveBeenCalled();
  complete(child);
  expect(await clicked).toEqual(await preparing);
});

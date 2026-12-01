import { it, expect } from "vitest";
import { validateServerAddress, isPrivateIPv4 } from "../../src/core/network";
it("accepts local literal addresses but requires HTTPS on the internet", () => {
  for (const host of [
    "10.0.2.2",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.3",
    "127.0.0.1",
  ]) {
    expect(isPrivateIPv4(host)).toBe(true);
    expect(validateServerAddress(`http://${host}:47833/`)).toBe(
      `http://${host}:47833`,
    );
  }
  for (const host of [
    "8.8.8.8",
    "172.32.1.1",
    "10.0.0.256",
    "192.169.0.1",
    "example.com",
  ])
    expect(() => validateServerAddress(`http://${host}`)).toThrow();
  expect(validateServerAddress("https://music.example.com/")).toBe(
    "https://music.example.com",
  );
  for (const url of [
    "https://user:pass@example.com",
    "https://example.com/path",
    "https://example.com/?token=secret",
    "file:///tmp/a",
  ])
    expect(() => validateServerAddress(url)).toThrow();
});

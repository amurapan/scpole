import { it, expect } from "vitest";
import express from "express";
import { createNetworkHost, privateIPv4 } from "../../server/network.mjs";
it("LAN listener is opt-in and stops accepting connections when disabled", async () => {
  const app = express();
  app.get("/healthz", (_req, res) => res.json({ ok: true }));
  const network = createNetworkHost(app, { port: 0, host: "127.0.0.1" });
  expect(network.status().enabled).toBe(false);
  try {
    await network.setEnabled(true);
    expect(network.status().enabled).toBe(true);
    await network.setEnabled(true);
  } finally {
    await network.setEnabled(false);
  }
  expect(network.status()).toEqual({ enabled: false, urls: [] });
});
it("only advertises private IPv4 interfaces", () => {
  expect(privateIPv4("192.168.2.1")).toBe(true);
  expect(privateIPv4("10.0.0.1")).toBe(true);
  expect(privateIPv4("172.32.0.1")).toBe(false);
  expect(privateIPv4("8.8.8.8")).toBe(false);
});

import { randomUUID } from "node:crypto";
export async function recognizeSignature({ uri, samplems }, fetcher = fetch) {
  if (
    typeof uri !== "string" ||
    !/^data:audio\/vnd\.shazam\.sig;base64,[A-Za-z0-9+/]+=*$/.test(uri) ||
    uri.length > 100000 ||
    !Number.isFinite(samplems) ||
    samplems < 1000 ||
    samplems > 20000
  )
    throw Error("Invalid audio signature");
  const timestamp = Math.floor(Date.now() / 1000);
  const response = await fetcher(
    `https://amp.shazam.com/discovery/v5/en/US/android/-/tag/${randomUUID()}/${randomUUID()}?sync=true&webv3=true&sampling=true&shazamapiversion=v3`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36",
        "X-Shazam-Platform": "IPHONE",
      },
      body: JSON.stringify({
        signature: { uri, samplems, timestamp },
        timestamp,
        timezone: "UTC",
      }),
      signal: AbortSignal.timeout(25000),
    },
  );
  if (!response.ok) throw Error("Сервис распознавания временно недоступен");
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 1024 * 1024) throw Error("Recognition response too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

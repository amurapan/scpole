const b64 = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)));
const bytes = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export interface ChatIdentity {
  privateKey: CryptoKey;
  publicKey: string;
}
export async function chatIdentity(): Promise<ChatIdentity> {
  if (!crypto.subtle)
    throw Error("Для шифрованного чата нужен HTTPS или приложение Поле.");
  const saved = sessionStorage.getItem("pole-chat-identity");
  if (saved) {
    const data = JSON.parse(saved);
    return {
      privateKey: await crypto.subtle.importKey(
        "jwk",
        data.privateKey,
        { name: "ECDH", namedCurve: "P-256" },
        false,
        ["deriveKey"],
      ),
      publicKey: data.publicKey,
    };
  }
  const keys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey"],
  );
  const publicKey = b64(await crypto.subtle.exportKey("raw", keys.publicKey));
  sessionStorage.setItem(
    "pole-chat-identity",
    JSON.stringify({
      publicKey,
      privateKey: await crypto.subtle.exportKey("jwk", keys.privateKey),
    }),
  );
  return { privateKey: keys.privateKey, publicKey };
}
async function chatKey(secret: string, identity: ChatIdentity, peer?: string) {
  if (peer) {
    const publicKey = await crypto.subtle.importKey(
      "raw",
      bytes(peer),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    return crypto.subtle.deriveKey(
      { name: "ECDH", public: publicKey },
      identity.privateKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function encryptMessage(
  text: string,
  secret: string,
  identity: ChatIdentity,
  peer?: string,
) {
  const iv = crypto.getRandomValues(new Uint8Array(12)),
    key = await chatKey(secret, identity, peer);
  return {
    iv: b64(iv.buffer),
    ciphertext: b64(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(text),
      ),
    ),
  };
}
export async function decryptMessage(
  message: { iv: string; ciphertext: string },
  secret: string,
  identity: ChatIdentity,
  peer?: string,
) {
  const key = await chatKey(secret, identity, peer);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(message.iv) },
      key,
      bytes(message.ciphertext),
    ),
  );
}

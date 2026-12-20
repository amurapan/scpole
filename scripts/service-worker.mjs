import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
const directory = process.argv[2] || "dist";
const assets = (await readdir(join(directory, "assets"))).map(
  (name) => "./assets/" + name,
);
const hash = createHash("sha256")
  .update(await readFile(join(directory, "index.html")))
  .digest("hex")
  .slice(0, 12);
const urls = [
  "./",
  "./index.html",
  "./site/index.html",
  "./icon.svg",
  "./icon.png",
  "./manifest.webmanifest",
  ...assets,
];
const worker = `const CACHE=${JSON.stringify("pole-shell-" + hash)};
const FILES=${JSON.stringify(urls)};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith('pole-shell-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/media/'))return;if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match(url.pathname.includes('/site')?'./site/index.html':'./index.html',{ignoreVary:true})));return;}event.respondWith(caches.match(event.request,{ignoreVary:true}).then(cached=>cached||fetch(event.request)));});`;
await writeFile(join(directory, "sw.js"), worker);
console.log(`Offline shell: ${urls.length} assets, ${hash}`);

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const read = path => readFile(new URL("../public" + (path === "/" ? "/index.html" : path), import.meta.url));

test("installed Gigaly caches its actual network and launcher images and serves them offline", async () => {
  const manifest = JSON.parse(await read("/manifest.webmanifest"));
  const expected = ["/logos/mtn.png", "/logos/airtel.png", "/logos/glo.jpeg", "/logos/9mobile.jpeg",
    "/brand/gigaly-mark.svg", "/brand/gigaly-apple-180.png", ...manifest.icons.map(icon=>icon.src)];
  const handlers = {}, files = new Map(), origin = "https://gigaly.example";
  const cache = {
    async addAll(paths) { for (const path of paths) files.set(path,await read(path)); },
    async match(request) { return files.get(new URL(request.url).pathname); }
  };
  runInNewContext((await read("/service-worker.js")).toString(), {
    URL, caches:{open:async()=>cache}, fetch:()=>assert.fail("Offline logo should use the cache"),
    self:{location:{origin},addEventListener:(event,fn)=>{handlers[event]=fn;},skipWaiting(){}}
  });
  let installed;
  handlers.install({waitUntil:value=>{installed=value;}});
  await installed;
  for (const path of expected) {
    let result;
    handlers.fetch({request:{method:"GET",url:origin+path},respondWith:value=>{result=value;}});
    assert.deepEqual(await result,await read(path));
  }
  assert.deepEqual([...files.keys()].sort(), [...expected].sort());
  for (const path of ["/", "/?google=return&code=test", "/prod.js", "/support.js", "/api/state", "/api/topup", "/v1/orders"]) {
    handlers.fetch({request:{method:"GET",url:origin+path},respondWith:()=>assert.fail("Pages, scripts and APIs must bypass the cache")});
  }
});

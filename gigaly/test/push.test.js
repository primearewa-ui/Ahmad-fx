import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { notifySupport, adminPush, pushEndpoint, pushImage, sendPushBatch } from "../lib/push.js";

const endpoint = "https://fcm.googleapis.com/fcm/send/sample:token";
const subscription = { id: 11, endpoint, p256dh: "A".repeat(87), auth: "B".repeat(22) };

test("notification endpoint allowlist excludes arbitrary outbound URLs", () => {
  for (const allowed of [endpoint, "https://updates.push.services.mozilla.com/wpush/v2/test", "https://web.push.apple.com/XYZ"]) {
    assert.equal(pushEndpoint(allowed), allowed);
  }
  for (const unsafe of [
    "https://127.0.0.1/private", "https://fcm.googleapis.com/other/endpoint",
    "https://fcm.googleapis.com.evil.example/fcm/send/test", "https://evil.example@fcm.googleapis.com/fcm/send/test",
    "http://fcm.googleapis.com/fcm/send/test", "https://web.push.apple.com.evil.example/test"
  ]) assert.equal(pushEndpoint(unsafe), null);
});

test("photo validation refuses mismatched content and active file types", () => {
  const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
  assert.equal(pushImage("data:image/png;base64," + png)?.mime, "image/png");
  assert.equal(pushImage("data:image/jpeg;base64," + png), null);
  assert.equal(pushImage("data:image/svg+xml;base64,PHN2Zy8+"), null);
});

test("admin broadcasts reject other roles and suspended admins before querying storage", async () => {
  const db = { from() { assert.fail("Must not query the database"); } };
  for (const user of [{ role: "customer" }, { role: "admin", suspended: true }])
    assert.equal((await adminPush(db, user, { action: "pushStart" })).status, 403);
});

test("push delivery counts acceptance separately and removes expired subscriptions", async () => {
  const removals = [];
  const db = { from(table) { return { delete() {
    const filters = { table };
    removals.push(filters);
    return { eq(column, value) { filters[column] = value; return this; } };
  } }; } };
  const payload = { id: "example", title: "Update", body: "Hello", image: "https://example.com/photo.png" };
  const options = { publicKey: "fixture" };
  const codes = [200, 410, 429];
  const rows = codes.map(code => ({ ...subscription, id: code, endpoint: endpoint + code }));
  const result = await sendPushBatch(db, rows, payload, options, async (sub, raw, controls) => {
    assert.deepEqual(JSON.parse(raw), payload);
    assert.equal(controls.timeout, 4000);
    const code = Number(sub.endpoint.slice(-3));
    if (code !== 200) throw { statusCode: code };
  });
  assert.deepEqual(result, { accepted: 1, expired: 1, failed: 1 });
  assert.deepEqual(removals, [{ table: "push_devices", id: 410, auth: subscription.auth, p256dh: subscription.p256dh, vapid_key: "fixture" }]);
});

test("worker displays the attached photo and opens its own notification detail page", async () => {
  const handlers = {}, seen = [];
  const id = "c060f74d-7247-4470-aff5-9d80af1174ff";
  const self = {
    addEventListener(name, callback) { handlers[name] = callback; },
    location: { origin: "https://gigaly.example" },
    registration: { async showNotification(title, opts) { seen.push([title, opts.image, opts.data]); } },
    clients: {
      async matchAll() { return []; },
      async openWindow(url) { seen.push(url); }
    }
  };
  runInNewContext(await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8"), { self, URL });
  let pending;
  const waitUntil = p => { pending = p; };
  handlers.push({ waitUntil, data: { json: () => ({ id, title: "Update", body: "Hello", image: "https://example.com/photo.png" }) } });
  await pending;
  handlers.notificationclick({ waitUntil, notification: { data: id, close() {} } });
  await pending;
  assert.deepEqual(seen, [["Update", "https://example.com/photo.png", id], "https://gigaly.example/?notification=" + id + "#notification"]);
  handlers.push({waitUntil,data:{json:()=>({support:true,title:"New conversation"})}});
  await pending;
  handlers.notificationclick({waitUntil,notification:{data:seen[2][2],close(){}}});
  await pending;
  assert.equal(seen[3],"https://gigaly.example/#admin");
});

test("support alerts go only to active opted-in admin devices for this push key",async()=>{
  const records=[
    ["admin",false,"key"],["admin",true,"key"],["customer",false,"key"],["admin",false,"old"]
  ].map(([role,suspended,vapid_key],id)=>({id,profiles:{role,suspended},vapid_key}));
  const db={from(table){
    assert.equal(table,"push_devices");
    return {data:records,select(fields){assert.match(fields,/profiles!inner/);return this},
      eq(path,value){this.data=this.data.filter(r=>path.split(".").reduce((o,k)=>o[k],r)===value);return this}};
  }};
  let sent;
  await notifySupport(db,"Customer reply",async(_,devices,msg)=>{sent={devices,msg}},{publicKey:"key"});
  assert.deepEqual(sent.devices,[records[0]]);
  assert.equal(sent.msg.support,true);
  assert.match(sent.msg.title,/Customer reply/);
});

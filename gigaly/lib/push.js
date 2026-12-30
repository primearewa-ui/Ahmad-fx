import { brandCopy } from "./brand.js";
import { randomUUID } from "node:crypto";
import webPush from "web-push";

const bucket = "gigaly-push";
const batchSize = 40;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const keyShape = (key, length) => typeof key === "string" && key.length === length && /^[\w-]+$/.test(key);
export const pushOptions = (env = process.env) => {
  const { PUSH_PUBLIC_KEY: publicKey, PUSH_PRIVATE_KEY: privateKey, PUSH_SUBJECT: subject } = env;
  if (!keyShape(publicKey, 87) || !keyShape(privateKey, 43)) return null;
  try {
    const url = new URL(subject);
    if ((url.protocol === "https:" && url.hostname !== "localhost") || (url.protocol === "mailto:" && url.pathname.includes("@")))
      return { subject, publicKey, privateKey };
  } catch { /* Optional until the owner sets up push. */ }
  return null;
};

export function pushEndpoint(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const u = new URL(value);
    if (u.href !== value || u.protocol !== "https:" || u.port || u.username || u.password || u.search || u.hash) return null;
    if (u.hostname === "fcm.googleapis.com" && /^\/fcm\/send\/[\w:-]+$/.test(u.pathname)) return u.href;
    if (u.hostname === "updates.push.services.mozilla.com" && /^\/wpush\/v[12]\/[\w-]+$/.test(u.pathname)) return u.href;
    if (u.hostname.endsWith(".push.apple.com") && /^\/[\w/-]+$/.test(u.pathname) && u.pathname !== "/") return u.href;
  } catch { /* Invalid URL. */ }
  return null;
}

export function pushSubscription(value) {
  const endpoint = pushEndpoint(value?.endpoint);
  const { p256dh, auth } = value?.keys || {};
  if (!endpoint || !keyShape(p256dh, 87) || !keyShape(auth, 22)) return null;
  return { endpoint, p256dh, auth };
}

export function pushImage(value) {
  if (typeof value !== "string" || value.length > 1_398_200) return null;
  const match = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const [, type, encoded] = match;
  const data = Buffer.from(encoded, "base64");
  if (!data.length || data.length > 1048576 || data.toString("base64") !== encoded) return null;
  const valid = {
    jpeg: data.subarray(0, 3).toString("hex") === "ffd8ff",
    png: data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
    webp: data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP"
  };
  return valid[type] ? { data, type, mime: "image/" + type } : null;
}

const problem = (status, message) => ({ status, error: message });
const storeProblem = () => problem(503, "Notification storage is unavailable. Check the push setup.");
const devices = db => db.from("push_devices");
const messages = db => db.from("push_messages");
const details = "id,title,body,image";
const deviceFields = "id,endpoint,p256dh,auth";

export async function changePushDevice(db, user, input) {
  if (input.action === "pushOff") {
    const endpoint = pushEndpoint(input.endpoint);
    if (!endpoint) return problem(400, "Invalid notification subscription.");
    const { error } = await devices(db).delete().eq("endpoint", endpoint).eq("user_id", user.id);
    return error ? storeProblem() : { ok: true };
  }
  const options = pushOptions();
  if (!options) return problem(503, "Phone notifications are not set up yet.");
  if (user.suspended) return problem(403, "This account cannot enable phone notifications.");
  const sub = pushSubscription(input.subscription);
  if (!sub) return problem(400, "This device's notification subscription is not supported.");
  const { error } = await devices(db).upsert({ ...sub, user_id: user.id, vapid_key: options.publicKey }, { onConflict: "endpoint" });
  return error ? storeProblem() : { ok: true };
}

export async function sendPushBatch(db, rows, message, options, sender = webPush.sendNotification.bind(webPush)) {
  const payload = JSON.stringify({ ...(message.support ? {support:true} : {}), id: message.id, title: brandCopy(message.title), body: brandCopy(message.body), image: message.image });
  const result = { accepted: 0, expired: 0, failed: 0 };
  for (let i = 0; i < rows.length; i += 10) {
    await Promise.all(rows.slice(i, i + 10).map(async row => {
      const sub = pushSubscription({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } });
      if (!sub) { result.failed++; return; }
      try {
        await sender({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload,
          { vapidDetails: options, TTL: 3600, timeout: 4000 });
        result.accepted++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          result.expired++;
          try { await devices(db).delete().eq("id", row.id).eq("p256dh", row.p256dh).eq("auth", row.auth).eq("vapid_key", options.publicKey); }
          catch { /* An expired subscription can be cleaned up on the next send. */ }
        } else result.failed++;
      }
    }));
  }
  return result;
}

export async function lookupPush(db, id) {
  if (typeof id !== "string" || !uuid.test(id)) return problem(404, "Notification not found.");
  const { data, error } = await messages(db).select(details).eq("id", id).maybeSingle();
  return error ? storeProblem() : data ? { ...data, title: brandCopy(data.title), body: brandCopy(data.body) } : problem(404, "Notification not found.");
}

export async function adminPush(db, user, input) {
  if (user.role !== "admin" || user.suspended) return problem(403, "Admins only.");
  const options = pushOptions();
  if (!options) return problem(503, "Phone notifications are not set up yet.");
  const scope = () => devices(db).select(deviceFields).eq("vapid_key", options.publicKey);
  let campaign;
  if (input.action === "pushContinue") {
    if (typeof input.id !== "string" || !uuid.test(input.id) || !Number.isInteger(input.cursor)) return problem(400, "Invalid notification batch.");
    const { data, error } = await messages(db).select(details + ",last_device,cursor")
      .eq("id", input.id).eq("admin_id", user.id).eq("vapid_key", options.publicKey).maybeSingle();
    if (error) return storeProblem();
    if (!data || data.cursor !== input.cursor || data.cursor >= data.last_device)
      return problem(409, "This notification batch has already been started or is unavailable.");
    campaign = data;
  } else {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const body = typeof input.body === "string" ? input.body.trim() : "";
    if (!title || title.length > 60 || !body || body.length > 200) return problem(400, "Enter a title and a message within the character limits.");
    const test = input.test === true;
    const endpoint = test ? pushEndpoint(input.endpoint) : null;
    if (test && !endpoint) return problem(400, "Enable notifications on this device to send a test.");
    const { data: target, error } = test
      ? await scope().eq("endpoint", endpoint).eq("user_id", user.id).maybeSingle()
      : await scope().order("id", { ascending: false }).limit(1).maybeSingle();
    if (error) return storeProblem();
    if (!target) return problem(400, test ? "Enable notifications on this device to send a test." : "No devices have enabled notifications yet.");
    const id = randomUUID();
    let image = null, path;
    if (input.photo != null) {
      const photo = pushImage(input.photo);
      if (!photo) return problem(400, "Choose a JPG, PNG or WebP photo up to 1 MB.");
      path = id + "." + photo.type;
      const storage = db.storage.from(bucket);
      const upload = await storage.upload(path, photo.data, { contentType: photo.mime, cacheControl: "86400" });
      if (upload.error) return storeProblem();
      image = storage.getPublicUrl(path).data.publicUrl;
    }
    campaign = { id, title, body, image, cursor: 0, last_device: test ? 0 : target.id };
    const { error: insertError } = await messages(db).insert({ ...campaign, admin_id: user.id, vapid_key: options.publicKey });
    if (insertError) {
      if (path) await db.storage.from(bucket).remove([path]);
      return storeProblem();
    }
    await db.from("admin_log").insert({ admin_id: user.id, action: test ? "push-test" : "push-broadcast", detail: { id } });
    if (test) return sendPushBatch(db, [target], campaign, options);
  }

  const { data: rows, error: listError } = await scope().gt("id", campaign.cursor).lte("id", campaign.last_device)
    .order("id").limit(batchSize + 1);
  if (listError) return storeProblem();
  const more = rows.length > batchSize, batch = rows.slice(0, batchSize);
  const cursor = more ? batch.at(-1).id : campaign.last_device;
  const { data: claim, error: claimError } = await messages(db).update({ cursor })
    .eq("id", campaign.id).eq("cursor", campaign.cursor).select("id").maybeSingle();
  if (claimError) return storeProblem();
  if (!claim) return problem(409, "This notification batch has already been started.");
  const result = await sendPushBatch(db, batch, campaign, options);
  return { ...result, next: more ? { id: campaign.id, cursor } : null };
}

// Chat alerts use opted-in staff devices only, never the public broadcast log.
export async function notifySupport(db, event, send = sendPushBatch, options = pushOptions()) {
  if (!options) return;
  const {data:rows,error} = await devices(db)
    .select("id,endpoint,auth,p256dh,vapid_key,profiles!inner(role,suspended)")
    .eq("profiles.role","admin").eq("profiles.suspended",false).eq("vapid_key",options.publicKey);
  if (error) throw error;
  if (rows.length) await send(db,rows,{
    title:"GIGASUB · "+event, body:"Open your support inbox to respond.", support:true
  },options);
}

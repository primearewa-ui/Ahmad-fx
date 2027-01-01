import { randomUUID } from "node:crypto";
import { notifySupport, pushImage } from "./push.js";

const operations = new Set(["read","send","older","close","reopen","assign","promote","edit","remove","avatar"]);
const identifier = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

// Decode and re-encode on the server, stripping metadata and any trailing content.
export async function supportPhoto(value, avatar) {
  const input = pushImage(value);
  if (!input) return null;
  const {default: sharp} = await import("sharp");
  try {
    const source = sharp(input.data, {limitInputPixels: 12000000, failOn:"warning"});
    if ((await source.metadata()).format !== input.type) return null;
    const size = avatar ? 256 : 1600;
    const data = await source.rotate().resize(size,size,{fit:avatar?"cover":"inside",withoutEnlargement:true})
      .flatten({background:"#fff"}).jpeg({quality:82}).toBuffer();
    return data.length <= 1048576 ? data : null;
  } catch { return null; }
}

export async function support(db,user,b,res) {
  const fail = (status,error)=>res.status(status).json({error});
  if (!operations.has(b.op)) return fail(400,"Unknown chat action.");
  if (["assign","promote","edit","remove"].includes(b.op) && user.role!=="admin") return fail(403,"Admins only.");
  const {op,peer,member,label,email,available,revision,request,content,before,filter} = b;
  if (op==="send" && ((request!=null && !identifier.test(request)) || typeof content!=="string" ||
      content.length>1200 || (!content.trim() && !b.photo))) return fail(400,"Enter a message or attach a photo.");
  if (op==="send" && !request && (b.desk!==undefined || b.photo)) return fail(400,"Missing message ID. Reopen support.");
  if (b.photo && !["send","avatar"].includes(op)) return fail(400,"Unexpected file.");
  const args = {op,peer,member,label,email,available,revision,request,content,before,filter,
    desk:b.desk===true,page:Number.isInteger(b.page)&&b.page>0?b.page:0};
  const run = params=>db.rpc("support_request",{uid:user.id,args:params});
  const bucket = "gigasub-support";
  if (b.photo || op==="avatar") {
    const {error} = await run({...args,op:op==="avatar"?"avatar-check":"upload"});
    if (error?.message==="Upload limit") return fail(429,"Photo limit reached. Please try again in an hour.");
    if (error) {
      if (["Staff only","Not assigned","Personal chat only","Admin only"].includes(error.message))
        return fail(403,"You no longer have access to this conversation.");
      if (error.message==="Stale agent" || error.message==="Assignment changed; refresh first")
        return fail(409,"Information changed. Refresh and retry.");
      return fail(503,"Could not prepare the photo. Please retry.");
    }
    const bytes = await supportPhoto(b.photo,op==="avatar");
    if (!bytes) return fail(400,"Choose a smaller JPEG, PNG or WebP photo (up to 1 MB after compression).");
    args.image = randomUUID()+".jpg";
    const result = await db.storage.from(bucket).upload(args.image,bytes,{contentType:"image/jpeg",upsert:false});
    if (result.error) return fail(503,"Photo upload failed. Please retry.");
  }
  const {data,error} = await run(args);
  // Only discard files known to be unreferenced. A network timeout can follow a successful commit.
  if (args.image && (data?.duplicate || ["P0001","40P01","40001"].includes(error?.code) || error?.code?.startsWith("23") || error?.code?.startsWith("22"))) {
    try {
      const removed = await db.storage.from(bucket).remove([args.image]);
      if (removed.error) console.warn("Support image cleanup failed", {image:args.image});
    } catch { console.warn("Support image cleanup failed", {image:args.image}); }
  }
  if (error) {
    if (["Staff only","Not assigned","Personal chat only"].includes(error.message))
      return fail(403,"You no longer have access to this conversation.");
    if (error.message==="Message limit") return fail(429,"Please wait a minute before sending again.");
    return fail(409,op==="promote"?"Check the registered email and display name. The user may already be an agent.":
      "Chat could not update. Refresh and check the latest status before retrying.");
  }
  if (data.event) await notifySupport(db,data.event).catch(()=>console.warn("Support push unavailable"));
  return res.json(data);
}

// Local UI fixture only. It does not load .env files or call external APIs.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {adminGuides} from "../lib/admin-guides.js";
const publicDir=fileURLToPath(new URL("../public",import.meta.url));
const admin={id:"11111111-1111-4111-8111-111111111111",name:"Preview owner",email:"owner@example.test",role:"admin",balance:725,pin:true};
const buyer={id:"22222222-2222-4222-8222-222222222222",name:"Preview customer",email:"buyer@example.test",role:"user",balance:500,pin:true};
const row={ref:"PREVIEW-01",created_at:"2027-01-02T12:00:00Z",target:"08000000000",network:"MTN",plan:"1 GB",status:"pending",amount:300,supplier_ref:"preview-vtu-1",profiles:{email:buyer.email}};
const fund={reference:"PREVIEW-DEPOSIT",created_at:row.created_at,amount:500,method:"KoraPay",profiles:row.profiles};
const activity={id:1,admin_id:admin.id,action:"vtuSync",detail:{network:"MTN"},created_at:row.created_at};
const authFixture=`window.supabase={createClient(){const s={access_token:localStorage.gigasubPreviewRole==="user"?"preview-user":localStorage.gigasubPreviewRole==="guest"?null:"preview-admin"};
const session=s.access_token?s:null;let cb;
return {auth:{onAuthStateChange(fn){cb=fn},getSession:async()=>({data:{session}}),
signOut:async()=>{localStorage.gigasubPreviewRole="guest";cb("SIGNED_OUT",null);return{error:null}},
signInWithPassword:async()=>{localStorage.gigasubPreviewRole="user";const session={access_token:"preview-user"};cb("SIGNED_IN",session);return {data:{session}}}},
channel(){return{on(){return this},subscribe(){return this}}},removeChannel(){},storage:{from(){return{}}}}}};`;
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".svg":"image/svg+xml",".jpeg":"image/jpeg",".webmanifest":"application/manifest+json"};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname;
  const token=req.headers.authorization;
  const user=token==="Bearer preview-admin"?admin:token==="Bearer preview-user"?buyer:null;
  const json=(data,status=200)=>{res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(data))};
  try {
    let b={};
    if(req.method==="POST"){let body="";for await(const c of req)body+=c;b=JSON.parse(body||"{}")}
    if(path==="/api/config")return json({url:"http://127.0.0.1",anon:"fixture"});
    if(path==="/api/state")return json({
      user,users:user?[user]:[],orders:user?[{id:row.ref,u:user.email,net:"MTN",phone:row.target,plan:"1 GB",amt:300,st:"pending",t:"13:00"}]:[],
      plans:{MTN:[["1 GB",300,"30 days"]]},notices:[],funds:[],cfg:{off:{},vtuCatalogue:false},
      chat:{online:true,unread:false,counts:{},agent:false},korapay:user?{history:[]}:null,
      vtuAdmin:user?.role==="admin"?{plans:[],sync:[]}:null,opay:{queue:[]}
    });
    if(path==="/api/admin"){
      if(user?.role!=="admin")return json({error:"Admins only"},403);
      switch(b.action){
        case "controlOverview":return json({metrics:{customers:1,active:1,liability:1225,deposits:500,wallet_refunds:0,orders:{delivered:0,pending:1,failed:0,day:0,week:0,month:0},popular:[]},orders:[row],activity:[activity]});
        case "controlCustomers":return json({rows:(!b.query||[buyer.name,buyer.email].some(x=>x.toLowerCase().includes(b.query.toLowerCase())))?[buyer]:[],more:false});
        case "controlCustomer":return json({profile:buyer,owner:true,orders:[row],funds:[fund],kora:[],opay:[],lastLogin:row.created_at,support:{closed:false,updated_at:row.created_at}});
        case "controlSupplier":return json({state:"connected",mode:"sandbox",balance:1000000,ms:5,walletStatus:"active",low:false});
        case "controlOrders":return json({rows:[row],more:false});
        case "controlOrder":return json({order:row,refund:null,canCheck:true});
        case "controlLedger":return json({rows:[fund],more:false});
        case "controlLog":return json({rows:[activity],more:false});
        case "controlDocs":return json({guides:adminGuides,owner:true});
        default:return json({error:"Writes are disabled in this UI preview."},403);
      }
    }
    if(path==="/api/me"&&b.action==="support"&&user)return json({online:true,version:1,count:0,threads:[],roster:[],
      messages:[{id:1,staff:true,welcome:true,body:"Thank you for contacting GigaSub support. We are connecting you to an agent right now.",created_at:row.created_at}]});
    if(path.startsWith("/api/"))return json({error:"This preview uses fixture data only."},404);
    if(path==="/fixture-supabase.js"){res.writeHead(200,{"Content-Type":"text/javascript"});return res.end(authFixture)}
    const resource=path==="/"?"/index.html":/^\/docs(?:\/[a-z-]+)?\/?$/.test(path)?"/help-centre.html":path;
    const file=resolve(publicDir,"."+resource);
    if(!file.startsWith(publicDir+sep)){res.writeHead(404);return res.end()}
    let data=await readFile(file);
    if(resource==="/index.html")data=data.toString().replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/[^"]+/, "/fixture-supabase.js");
    res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream","Cache-Control":"no-store"});res.end(data);
  } catch {if(!res.headersSent)res.writeHead(404);res.end("Not found")}
});
server.listen(4181,"0.0.0.0",()=>console.log("GigaSub fixture listening on http://localhost:4181"));

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../public/prod.js", import.meta.url), "utf8");
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

async function run({ search = "", session = null, states = [], initialEvent = true, configHang = false, exchangeDelay = 0, signoutError = false } = {}) {
  const classes = new Set(["auth-loading"]);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      id, hidden:false, textContent:"", dataset:{}, open:false,
      addEventListener(){}, replaceChildren(){}, setAttribute(){},
      classList:{toggle(){}}
    });
    return elements.get(id);
  };
  const body = {classList:{
    add(...v){ v.forEach(x=>classes.add(x)); },
    remove(...v){ v.forEach(x=>classes.delete(x)); },
    contains(v){ return classes.has(v); }
  }};
  const events = {};
  const listeners = {};
  const timerEvents = [];
  const location = {
    origin:"https://ahmad-fx-seven.vercel.app", pathname:"/", search, hash:"",
    replacements:[],
    replace(url){ this.replacements.push(url); },
    reload(){ this.replacements.push("reload"); },
    assign(url){ this.replacements.push(url); }
  };
  const history = {state:null, replaceState(state, unused, url){
    this.state=state;
    const parsed=new URL(url,location.origin);
    location.pathname=parsed.pathname; location.search=parsed.search; location.hash=parsed.hash;
  }};
  const calls = {exchange:0, state:0, renders:0, signout:0};
  const sb = {
    auth:{
      async exchangeCodeForSession(){ calls.exchange++; if(exchangeDelay) await new Promise(resolve=>setTimeout(resolve,exchangeDelay)); return {data:{session},error:null}; },
      async signOut(options){ calls.signout++; calls.scope=options?.scope; if(signoutError) return {error:new Error("failed")}; events.auth("SIGNED_OUT",null); return {error:null}; },
      onAuthStateChange(fn){ events.auth=fn; if(initialEvent) queueMicrotask(()=>fn("INITIAL_SESSION",session)); },
      async getSession(){ return {data:{session},error:null}; }
    },
    channel(){return {on(){return this},subscribe(){return this}}},
    removeChannel(){}
  };
  const S = {user:null, plans:{MTN:[]}, cfg:{}, notices:[]};
  const V = {net:"MTN", pi:0, svc:"data", r:"buy"};
  const doc = {
    body, hidden:true, activeElement:null,
    getElementById:element, querySelector:()=>element("live"), querySelectorAll:()=>[],
    addEventListener(type,fn){ (listeners[type] ||= []).push(fn); }, createElement:()=>element("created")
  };
  const window = {addEventListener(){},matchMedia:()=>({matches:false})};
  const context = {
    window, document:doc, navigator:{}, location, history, S, V,
    PAGES:{buy:()=>"",admin:()=>"",wallet:()=>""}, SCR:{wal:()=>""},
    gated:fn=>fn, AT:[], $:element, say(){}, toast(){}, render(){calls.renders++;},
    localStorage:{setItem(){},getItem(){return null}},
    sessionStorage:{setItem(){},getItem(){return "1"},removeItem(){}},
    supabase:{createClient:()=>sb}, URLSearchParams, URL, AbortController,
    setTimeout:(fn,ms)=>setTimeout(()=>{
      fn();
      if(ms>=15000) timerEvents.push({retryHidden:element("account-wait-retry").hidden, message:element("account-wait-message").textContent});
    },ms>=15000?60:ms), clearTimeout,
    setInterval:()=>0, clearInterval, queueMicrotask, console,
    fetch:async (url,{signal}={})=>{
      if(url==="/api/config") return {ok:true,json:async()=>{
        if(configHang) return new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(new Error("aborted"))));
        return {url:"https://example.supabase.co",anon:"public"};
      }};
      if(url==="/api/state"){
        calls.state++;
        const state=states.shift();
        if(state==="hang") return new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(new Error("aborted"))));
        if(state==="error") return {ok:false,json:async()=>({error:"unavailable"})};
        return {ok:true,json:async()=>state || {user:null,users:[],plans:{},orders:[],funds:[],notices:[],cfg:{}}};
      }
      throw new Error("unexpected request");
    }
  };
  vm.createContext(context);
  await vm.runInContext(source, context);
  return {classes,elements,element,events,listeners,timerEvents,location,calls,S};
}

const user={name:"Customer",email:"customer@example.test",role:"customer"};
const state={user,users:[{...user,balance:42}],plans:{},orders:[],funds:[],notices:[],cfg:{}};
const session={access_token:"fixture"}; // Synthetic session for the local test harness.

test("Google callback continues startup without reloading and ignores duplicate session events", async()=>{
  const app=await run({search:"?google=return&code=synthetic",session,states:[state]});
  await tick();
  assert.equal(app.calls.exchange,1);
  assert.equal(app.calls.state,1);
  assert.equal(app.location.hash,"#buy");
  assert.deepEqual(app.location.replacements,[]);
  assert.equal(app.S.user.email,user.email);
  assert.equal(app.S.users[0].balance,42);
  assert.equal(app.classes.has("auth-loading"),false);
  assert.equal(app.classes.has("account-pending"),false);
  app.events.auth("SIGNED_IN",session);
  await tick();
  assert.equal(app.calls.state,1);
});

test("slow account loading offers retry and keeps authenticated state separate", async()=>{
  const app=await run({search:"?google=return&code=synthetic",session,states:["hang",state]});
  await tick();
  assert.equal(app.classes.has("auth-loading"),false);
  assert.equal(app.classes.has("account-pending"),true);
  await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal(app.element("account-wait-retry").hidden,false);
  assert.equal(app.S.user,null);
  app.element("account-wait-retry").onclick();
  await tick();
  assert.equal(app.S.user.email,user.email);
  assert.equal(app.classes.has("account-pending"),false);
});

test("restored session loads account and cancelled Google flow returns to login", async()=>{
  const app=await run({session,states:[state],initialEvent:false});
  await tick();
  assert.equal(app.S.user.email,user.email);
  const cancelled=await run({search:"?error=access_denied"});
  assert.deepEqual(cancelled.location.replacements,["/?signin=cancelled#login"]);
});

test("missing account profile offers retry without fabricating a balance", async()=>{
  const app=await run({search:"?google=return&code=synthetic",session,states:[{
    user:null,users:[],plans:{},orders:[],funds:[],notices:[],cfg:{}
  }]});
  await tick();
  assert.equal(app.S.user,null);
  assert.equal(app.element("account-wait-retry").hidden,false);
  assert.equal(app.classes.has("account-pending"),true);
});

test("signed-out startup leaves login available", async()=>{
  const app=await run({});
  await tick();
  assert.equal(app.S.user,null);
  assert.equal(app.classes.has("auth-loading"),false);
  assert.equal(app.classes.has("account-pending"),false);
});


test("a stalled configuration body exposes recovery", async()=>{
  const app=await run({configHang:true});
  assert.equal(app.classes.has("auth-loading"),false);
  assert.equal(app.element("account-wait-retry").hidden,false);
});

test("late callback success removes the obsolete retry action", async()=>{
  const app=await run({search:"?google=return&code=synthetic",session,exchangeDelay:90,states:["hang"]});
  assert.ok(app.timerEvents.some(e=>e.retryHidden===false && /Sign-in is taking longer/.test(e.message)));
  assert.equal(app.element("account-wait-retry").hidden,true);
  assert.equal(app.element("account-wait-retry").onclick,null);
});

test("a missing profile lets the customer sign out explicitly", async()=>{
  const app=await run({search:"?google=return&code=synthetic",session,states:[{
    user:null,users:[],plans:{},orders:[],funds:[],notices:[],cfg:{}
  }]});
  await tick();
  assert.equal(app.element("account-wait-signout").hidden,false);
  await app.element("account-wait-signout").onclick();
  await tick();
  assert.equal(app.calls.signout,1);
  assert.equal(app.calls.scope,"local");
  assert.equal(app.classes.has("account-pending"),false);
});


test("a sign-out error keeps recovery available", async()=>{
  const app=await run({session,signoutError:true,states:[{
    user:null,users:[],plans:{},orders:[],funds:[],notices:[],cfg:{}
  }]});
  await tick();
  await app.element("account-wait-signout").onclick();
  assert.equal(app.calls.signout,1);
  assert.equal(app.classes.has("account-pending"),true);
  assert.equal(app.element("account-wait-signout").disabled,false);
  assert.match(app.element("account-wait-message").textContent,/Could not sign out/);
});


test("a failed account refresh still renders the current account", async()=>{
  const app=await run({session,states:[state,"error"]});
  await tick();
  const before=app.calls.renders;
  const button={dataset:{act:"opayRefresh"}};
  await app.listeners.click[0]({
    target:{closest:()=>button},stopImmediatePropagation(){},preventDefault(){}
  });
  assert.ok(app.calls.renders > before);
  assert.equal(app.S.user.email,user.email);
  assert.equal(app.classes.has("account-pending"),false);
});

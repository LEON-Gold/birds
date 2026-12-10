// Two phones (two separate Chrome profiles) against a real server on a throw-away data dir: first sign-up, login, lock after
// 10 wrong passwords, sync both ways, same record edited on both (newer wins), delete = tombstone, photos, server down →
// offline queue → server back, nothing lost.   node server/test.mjs   (Chrome; ports 3077 / 9398)
import { spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."), SP=fs.mkdtempSync(path.join(os.tmpdir(),"birds-srv-"));
let f=0; const ok=(n,c,x="")=>{console.log((c?"ok   ":"FAIL ")+n+(c?"":"  "+x)); if(!c)f++};
let srv=spawn("node",[ROOT+"/server/index.mjs"],{env:{...process.env,PORT:"3077",DATA_DIR:SP+"/bdata"},stdio:["ignore","pipe","inherit"]});
await new Promise(r=>srv.stdout.once("data",r));
const prof=fs.mkdtempSync(path.join(SP,"ch-"));
const ch=spawn(process.env.CHROME||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",["--headless=new","--disable-gpu","--user-data-dir="+prof,"--remote-debugging-port=9398","about:blank"],{stdio:"ignore"});
let v;for(let i=0;i<50&&!v;i++){await new Promise(r=>setTimeout(r,200));try{v=await (await fetch("http://127.0.0.1:9398/json/version")).json()}catch{}}
const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const W=new Map(),errs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&W.has(m.id)){W.get(m.id)(m);W.delete(m.id)} if(m.method==="Runtime.exceptionThrown")errs.push(m.params.exceptionDetails.exception?.description||"err")};
const send=(method,params={},sessionId)=>new Promise(r=>{const i=++id;W.set(i,r);ws.send(JSON.stringify({id:i,method,params,sessionId}))});
async function phone(){ const ctx=(await send("Target.createBrowserContext",{})).result.browserContextId;
  const {result:{targetId}}=await send("Target.createTarget",{url:"http://127.0.0.1:3077/",browserContextId:ctx});
  const {result:{sessionId}}=await send("Target.attachToTarget",{targetId,flatten:true}); await send("Runtime.enable",{},sessionId);
  await new Promise(r=>setTimeout(r,1500));
  return async js=>{const r=await send("Runtime.evaluate",{expression:`(async()=>{const DB=window.__birds.DB;${js}})()`,awaitPromise:true,returnByValue:true},sessionId); if(r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value;}; }
const S=ms=>`await new Promise(r=>setTimeout(r,${ms}));`;
try{
 const A=await phone(), Bp=await phone();
 ok("empty server: no users", (await A("return DB.hasUsers()"))===false);
 const u=await A(`const u=await DB.addUser("علی","۱۲۳۴");return u`); ok("first sign-up signs in", u && (await A("return !!DB.me()")));
 ok("signup closed once a user exists", (await (await fetch("http://127.0.0.1:3077/api/signup",{method:"POST",body:JSON.stringify({name:"x",pass:"y"})})).status)===403);
 await A(`await DB.addUser("مریم","abcd");`);
 ok("phone B opened on the empty server learns users exist (state re-asked)", (await Bp(`document.dispatchEvent(new Event("visibilitychange"));`+S(400)+"return DB.hasUsers()"))===true);
 const C=await phone(); ok("a phone opened now sees users exist", (await C("return DB.hasUsers()"))===true);
 ok("phone B logs in as مریم", !!(await Bp(`return await DB.login("مریم","abcd")`)));
 ok("wrong password → null", (await Bp(`return await DB.login("مریم","x")`))===null);
 // the lock check via raw API
 let locked=0; for(let i=0;i<11;i++){const r=await fetch("http://127.0.0.1:3077/api/login",{method:"POST",body:JSON.stringify({name:"علی",pass:"bad"})}); if(r.status===429)locked=1;}
 ok("10 wrong passwords lock the name (429)", locked);
 const b=await A(`const b=DB.save("birds",{name:"طوطی",cage:"C1"});await DB.sync();return b`);
 await Bp(`await DB.sync();`); ok("A's bird reaches B", (await Bp(`return (DB.get("birds","${b.id}")||{}).name`))==="طوطی");
 ok("by = A's user on B", (await Bp(`return DB.get("birds","${b.id}").by`))===u.id);
 // both edit at once: different records + same record, newer wins, nothing lost
 await A(`DB.save("birds",{name:"قناری"});DB.save("birds",{...DB.get("birds","${b.id}"),color:"سبز"});`);
 await Bp(S(20)+`DB.save("birds",{name:"مرغ عشق"});DB.save("birds",{...DB.get("birds","${b.id}"),name:"طوطی کاسکو"});`);
 await Promise.all([A("await DB.sync()"),Bp("await DB.sync()")]); await A("await DB.sync()"); await Bp("await DB.sync()");
 const la=await A(`return DB.all("birds").map(x=>x.name).sort().join()`), lb=await Bp(`return DB.all("birds").map(x=>x.name).sort().join()`);
 ok("both phones: 3 birds, no add lost", la===lb && la.split(",").length===3, la+" | "+lb);
 ok("same record: B's later edit wins on both", (await A(`return DB.get("birds","${b.id}").name`))==="طوطی کاسکو" && (await Bp(`return DB.get("birds","${b.id}").name`))==="طوطی کاسکو");
 // delete on B → tombstone on A
 await Bp(`DB.remove("birds","${b.id}");await DB.sync();`); await A("await DB.sync()");
 ok("delete reaches A and stays a tombstone", !(await A(`return DB.get("birds","${b.id}")`)) && JSON.parse(fs.readFileSync(SP+"/bdata/db.json","utf8")).data.birds[b.id].del===true);
 // offline queue: server down, save, server up, sync
 // photos
 const ph=await A(`const c=document.createElement("canvas");c.width=40;c.height=30;c.getContext("2d").fillRect(0,0,9,9);const bl=await new Promise(r=>c.toBlob(r,"image/png"));const id=await DB.addPhoto(new File([bl],"p.png"));await DB.sync();return id`);
 ok("photo uploaded as a file", fs.existsSync(SP+`/bdata/photos/${ph}.jpg`));
 ok("phone B downloads the photo", (await Bp(`return (await DB.photoUrl("${ph}")).startsWith("blob:")`)));
 ok("no hash or token in db.json", !/hash|salt|token/.test(fs.readFileSync(SP+"/bdata/db.json","utf8")));
 ok("API without a session → 401", (await fetch("http://127.0.0.1:3077/api/sync",{method:"POST",body:"{}"})).status===401);
 ok("path escape refused", ![200].includes((await fetch("http://127.0.0.1:3077/..%2f..%2fserver%2findex.mjs")).status));
 // server down: A saves offline (queued); server back on the same data dir: it goes up, B gets it, nothing else lost
 srv.kill("SIGTERM"); await new Promise(r=>setTimeout(r,500));
 const off=await A(`const x=DB.save("birds",{name:"آفلاین"});await DB.sync();return {id:x.id,st:DB.info().status,w:DB.info().waiting}`);
 ok("offline: saved on the phone, queued, status offline", off.st==="offline" && off.w>=1, JSON.stringify(off));
 srv=spawn("node",[ROOT+"/server/index.mjs"],{env:{...process.env,PORT:"3077",DATA_DIR:SP+"/bdata"},stdio:["ignore","pipe","inherit"]}); await new Promise(r=>srv.stdout.once("data",r));
 await A("await DB.sync()"); await Bp("await DB.sync()");
 ok("server back: the queued bird reaches B, sessions and data survived the restart", (await Bp(`return (DB.get("birds","${off.id}")||{}).name`))==="آفلاین" && (await A("return DB.info().waiting"))===0 && (await Bp(`return DB.all("birds").length`))===3);
 await Bp(`DB.logout();`); ok("logout", !(await Bp("return !!DB.me()")));
 ok("no page errors", errs.length===0, errs.join(" | "));
}catch(e){ok("run finished",false,e.message)}
ws.close();ch.kill();srv.kill("SIGTERM");await new Promise(r=>setTimeout(r,300));console.log(f?f+" FAIL":"all ok");fs.rmSync(SP,{recursive:true,force:true});process.exit(f?1:0);

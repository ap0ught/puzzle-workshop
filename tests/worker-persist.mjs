import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {rmSync, existsSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

// Regression test for the Durable Object persistence bug: the room row was
// written with `UPDATE ... WHERE id=1` but the row was never inserted, so no
// state ever reached durable storage and a recycled/restarted object lost the
// whole room ("Room not found"), which made every subsequent action — pickup,
// load, place — fail. The room must survive a full worker restart.
const REPO=fileURLToPath(new URL('..', import.meta.url));
const PORT=8801,HOST='127.0.0.1',BASE=`http://${HOST}:${PORT}`;
const ORIGIN='http://localhost:5173'; // on the allowlist in worker/wrangler.toml
const PERSIST=existsSync('/tmp/opencode/pw/persist-test')?'/tmp/opencode/pw/persist-test':'/tmp/opencode/pw/persist-test';
rmSync(PERSIST,{recursive:true,force:true});mkdirSync(PERSIST,{recursive:true});

function startWorker(){
 const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--config','worker/wrangler.toml','--port',String(PORT),'--ip',HOST,'--persist-to',PERSIST],{cwd:REPO,stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
 child.dump=()=>output;
 return child;
}
async function waitHealthy(ms=60000){
 const end=Date.now()+ms;
 for(;;){
  try{
   const r=await fetch(`${BASE}/health`,{headers:{Origin:ORIGIN}});
   if(r.status===200)return;
  }catch{}
  if(Date.now()>end)throw new Error('worker did not become healthy');
  await sleep(250);
 }
}
function request(method,path,body){
 const data=body?JSON.stringify(body):null;
 return new Promise((resolve,reject)=>{
  const req=http.request({host:HOST,port:PORT,method,path,headers:{Origin:ORIGIN,...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{})}},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>resolve({status:res.statusCode,body:()=>b?JSON.parse(b):null}));});
  req.on('error',reject);if(data)req.write(data);req.end();
 });
}
const stop=async(child)=>{child.kill('SIGTERM');await sleep(1500);};

let child;
try{
 child=startWorker();await waitHealthy();

 // Create a room and make one move while the worker is up.
 const created=await request('POST','/api/room',{type:'create',name:'Ada',lineup:[0,1,2,3,4,5,6,7]});
 assert.equal(created.status,200);
 const code=created.body().code,token=created.body().token;
 assert.match(code,/[A-HJ-NP-Z2-9]{8}/);
 const picked=await request('POST',`/api/room/${code}`,{type:'pickup',code,token,item:'pipe0'});
 assert.equal(picked.status,200);
 assert.equal(picked.body().state.items.find(i=>i.id==='pipe0').owner,1);

 // Kill the worker: every in-memory Durable Object instance is destroyed.
 await stop(child);

 // Start a fresh worker over the SAME persistence directory.
 child=startWorker();await waitHealthy();

 // The room and the move must have been reloaded from durable storage.
 const seen=await request('GET',`/api/room/${code}`);
 assert.equal(seen.status,200,'room must survive a worker restart');
 const pipe=seen.body().state.items.find(i=>i.id==='pipe0');
 assert.equal(pipe.owner,1,'the pickup must survive a worker restart');
 assert.equal(seen.body().state.players[0].name,'Ada');
 console.log('PASS: room state persists to durable storage and reloads after a full worker restart');
}
catch(error){
 console.error(error.message);
 if(child)console.error('--- wrangler output ---\n'+child.dump().slice(-3000));
 process.exitCode=1;
}
finally{if(child)child.kill('SIGTERM');}

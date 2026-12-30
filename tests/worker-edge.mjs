import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const PORT=8803,HOST='127.0.0.1',BASE=`http://${HOST}:${PORT}`;
const ORIGIN='http://localhost:5173'; // on the allowlist in worker/wrangler.toml
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--config','worker/wrangler.toml','--port',String(PORT),'--ip',HOST],{cwd:fileURLToPath(new URL('..',import.meta.url)),stdio:['ignore','pipe','pipe']});
let output='';
child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
let code='';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function request(method,path,{origin=ORIGIN,body,raw}={}){
	const data=raw??(body?JSON.stringify(body):null);
	return new Promise((resolve,reject)=>{
		const req=http.request({host:HOST,port:PORT,method,path,headers:{...(origin?{Origin:origin}:{}),...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{})}},res=>{let buf='';res.on('data',c=>buf+=c);res.on('end',()=>resolve({status:res.statusCode,body:()=>buf?JSON.parse(buf):null}));});
		req.on('error',reject);if(data)req.write(data);req.end();
	});
}
function openSocket(token){
	const ws=new WebSocket(`${BASE}/api/room/${code}?token=${encodeURIComponent(token)}`,{headers:{origin:ORIGIN}});
	const queue=[],waiters=[];let failed=null;
	ws.onmessage=e=>{const m=JSON.parse(e.data),w=waiters.shift();if(w){clearTimeout(w.timer);w.resolve(m);}else queue.push(m);};
	ws.onerror=()=>{if(waiters.length)for(const w of waiters.splice(0)){clearTimeout(w.timer);w.reject(Error('socket error'));}else failed=Error('socket error');};
	const next=timeoutMs=>new Promise((resolve,reject)=>{
		const buffered=queue.shift();if(buffered!==undefined)return resolve(buffered);
		if(failed)return reject(failed);
		const w={timer:setTimeout(()=>{const i=waiters.indexOf(w);if(i>=0)waiters.splice(i,1);reject(Error('timed out waiting for socket message'));},timeoutMs||10000),resolve:resolve,reject:reject};
		waiters.push(w);
	});
	return {ws,next,send:m=>ws.send(m),close:()=>ws.close()};
}
try{
	let end=Date.now()+45000;
	for(;;){try{if((await request('GET','/health')).status===200)break;}catch{}if(Date.now()>end)throw Error('wrangler dev did not become healthy in 45s\n'+output);await sleep(250);}
	const created=await request('POST','/api/room',{body:{type:'create',name:'Ada'}});
	assert.equal(created.status,200);
	code=created.body().code;
	const token=created.body().token;

	// Creating a room over an existing code is a 409 — the retry loop in index.ts depends on it.
	const again=await request('POST','/api/room/'+code,{body:{type:'create',name:'Evil'}});
	assert.equal(again.status,409);assert.equal(again.body().error,'Room already exists.');
	assert.equal((await request('GET','/api/room/'+code)).body().state.players[0].name,'Ada','the room is unchanged');

	// A malformed JSON body is a 400 with a stable message.
	const malformed=await request('POST','/api/room/'+code,{raw:'not json'});
	assert.equal(malformed.status,400);assert.equal(malformed.body().error,'Malformed request.');

	// A non-create action to the code-less endpoint with an invalid body code
	// never reaches a room object (the DO name is the URL code, never body.code).
	const badCode=await request('POST','/api/room',{body:{type:'join',code:'BAD!'}});
	assert.equal(badCode.status,400);assert.equal(badCode.body().error,'Room not found.');

	// A 17-room lineup is rejected and falls back to the default eight.
	const long=await request('POST','/api/room',{body:{type:'create',name:'Long',lineup:Array.from({length:17},(_,i)=>i%8)}});
	assert.equal(long.status,200);
	assert.deepEqual(long.body().state.lineup,[0,1,2,3,4,5,6,7]);
	assert.equal(long.body().state.rooms.length,8);

	// An oversized create body is refused before it is parsed.
	const huge=await request('POST','/api/room',{body:{type:'create',name:'Big',junk:'x'.repeat(9000)}});
	assert.equal(huge.status,413);assert.equal(huge.body().error,'Request too large.');

	// Unknown API paths are a 404.
	const unknown=await request('GET','/api/other');
	assert.equal(unknown.status,404);assert.equal(unknown.body().error,'Not found.');

	// The websocket answers the client keepalive contract: ping in, pong out.
	const a=openSocket(token);
	const first=await a.next();
	assert.equal(first.type,'state');
	a.send('ping');
	const pong=await a.next();
	assert.equal(pong.type,'pong');
	a.close();
	console.log('PASS: worker create-on-existing 409, malformed body 400, invalid code 400, oversize lineup fallback, 413 on oversized body, unknown path 404, websocket ping/pong');
}catch(error){
	console.error(error.message);
	console.error('--- wrangler output ---\n'+output.slice(-4000));
	process.exitCode=1;
}finally{child.kill('SIGTERM');}

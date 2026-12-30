// End-to-end test for the embedded Incremancer co-op defense (remote edition).
// Two separate browser profiles (two "devices") share one room through the
// local Worker; the Incremancer iframe in each device's defense panel must
// stay in lockstep:
//   1. the host iframe's first sync reaches the room and renders on the
//      mirror device ("TOWN 1", "X is defending — you are mirroring");
//   2. a state change inside the host iframe (blood = 12345) propagates
//      iframe -> parent window -> room -> parent window -> mirror iframe;
//   3. the mirror iframe never pushes to the room (mirror discipline);
//   4. no console or page errors on either device.
//
// The vendored game carries two one-line fixes over the public build:
// its Kongregate anti-hotlink rickroll (which rickrolls any non-Kongregate
// iframe embed, breaking the game the moment it is embedded) and a
// double-escaped quote in the save-editor block that was a SyntaxError in
// the upstream bundle. Both are inert for top-level play; both are fatal
// when the game runs as our defense iframe.
import {chromium} from 'playwright';
import {spawn, execFileSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const REPO=fileURLToPath(new URL('..', import.meta.url));
// 5173 is on the allowlist in worker/wrangler.toml (the documented local-dev
// origin), so the E2E exercises the real config, not an override. Ports and
// the worker config are overridable so a second E2E can run in parallel
// (e.g. while another session holds 5173/8799).
const WORKER_PORT=Number(process.env.E2E_WORKER_PORT||8799), SITE_PORT=Number(process.env.E2E_SITE_PORT||5173);
const WORKER_CONFIG=process.env.E2E_WORKER_CONFIG||'worker/wrangler.toml';
const SITE=`http://127.0.0.1:${SITE_PORT}`;

let failures=0;
const ok=msg=>console.log('ok:   '+msg);
const fail=msg=>{failures++;console.error('FAIL: '+msg);};
const check=(cond,msg)=>cond?ok(msg):fail(msg);

function build(roomApi){
  const env={...process.env};
  if(roomApi)env.VITE_ROOM_API=roomApi;else delete env.VITE_ROOM_API;
  execFileSync('npm',['run','build'],{cwd:REPO,stdio:'inherit',env});
}
const startWorker=()=>spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--config',WORKER_CONFIG,'--port',String(WORKER_PORT),'--ip','127.0.0.1'],{cwd:REPO,stdio:['ignore','pipe','pipe']});
const startSite=()=>spawn('python3',['-m','http.server',String(SITE_PORT),'--directory','docs'],{cwd:REPO,stdio:'ignore'});
async function waitHttp(url,ms=60000){const end=Date.now()+ms;for(;;){try{await fetch(url);return;}catch{}if(Date.now()>end)throw new Error('not ready: '+url);await sleep(300);}}
async function waitUntil(fn,ms,msg){const end=Date.now()+ms;for(;;){try{const v=await fn();if(v)return v;}catch{}if(Date.now()>end)throw new Error('timeout: '+msg);await sleep(250);}}
const watch=(page,arr)=>{page.on('pageerror',e=>arr.push('pageerror: '+e.message));page.on('console',m=>{if(m.type()==='error')arr.push('console: '+m.text());});};

// Read {blood, level, state} of the game model inside an Incremancer iframe.
const ZM_READ=()=>{try{const rs=angular.element(document.documentElement).injector().get('$rootScope');const zm=rs&&rs.$$childHead&&rs.$$childHead.zm;const m=zm&&zm.model;return m?{blood:m.persistentData.blood,level:m.level,state:m.currentState}:null;}catch(e){return null;}};
// Resolve the game's Frame object by URL (FrameLocator has no .evaluate).
const gameFrame=page=>page.frames().find(f=>f.url().includes('/incremancer/'));
const zmState=async page=>{const f=gameFrame(page);return f?await f.evaluate(ZM_READ):null;};

try{
  build(`http://127.0.0.1:${WORKER_PORT}`);
  const worker=startWorker(),site=startSite();
  try{
    await waitHttp(`http://127.0.0.1:${WORKER_PORT}/health`);
    await waitHttp(SITE);
    const browser=await chromium.launch();
    try{
      const ctxA=await browser.newContext(),ctxB=await browser.newContext();
      const pageA=await ctxA.newPage(),pageB=await ctxB.newPage();
      const errsA=[],errsB=[];watch(pageA,errsA);watch(pageB,errsB);

      await pageA.goto(SITE);
      await pageA.fill('input[placeholder="Player name"]','Ada');
      await pageA.click('button:has-text("Create a room")');
      const code=await waitUntil(async()=>{const t=await pageA.textContent('.connection');const m=t.match(/ROOM ([A-Z2-9]{8})/);return m&&m[1];},20000,'create room');
      ok('A created room '+code);

      await pageB.goto(SITE);
      await pageB.fill('input[placeholder="Player name"]','Bo');
      await pageB.fill('input[placeholder="8-character code"]',code);
      await pageB.click('button:has-text("Join room")');
      await waitUntil(async()=>(await pageB.$$('.player')).length>=2,15000,'B sees two players');
      await waitUntil(async()=>(await pageA.$$('.player')).length>=2,15000,'A sees two players');

      // Both devices boot the embedded game.
      await waitUntil(()=>zmState(pageA),30000,'A iframe boots');
      await waitUntil(()=>zmState(pageB),30000,'B iframe boots');
      ok('both devices booted the embedded game');

      // 1. First host sync reached the room and rendered on both devices.
      const barA=pageA.locator('.incremancerBar');
      const barB=pageB.locator('.incremancerBar');
      await waitUntil(async()=>(await barA.textContent()).includes('TOWN 1'),20000,'A bar shows shared game');
      await waitUntil(async()=>(await barB.textContent()).includes('TOWN 1'),20000,'B bar shows shared game');
      check((await barA.textContent()).includes('you are defending'),'A (lowest id) is the defense host');
      const bbar=(await barB.textContent());
      check(bbar.includes('Ada is defending')&&bbar.includes('you are mirroring'),'B mirrors: "Ada is defending — you are mirroring"');

      // Capture every sync the mirror iframe posts (there must be none).
      await pageB.evaluate(()=>{window.__syncs=[];window.addEventListener('message',e=>{if(e.data&&e.data.src==='incremancer'&&e.data.type==='sync')window.__syncs.push(e.data);});});

      // 2. Full loop: change state inside A's iframe; it must appear inside
      //    B's iframe via the room (not by any direct route).
      await gameFrame(pageA).evaluate(()=>{const rs=angular.element(document.documentElement).injector().get('$rootScope');rs.$$childHead.zm.model.persistentData.blood=12345;});
      await waitUntil(async()=>(await zmState(pageB)).blood===12345,25000,'B iframe receives A\'s blood change');
      check((await zmState(pageA)).blood===12345,'A iframe holds the change');
      ok('host->room->mirror propagation works (blood 12345)');

      // 3. Mirror discipline: B's iframe never pushed a sync to the room.
      await sleep(2500); // allow a stray push its tick window
      const bSyncs=await pageB.evaluate(()=>window.__syncs.length);
      check(bSyncs===0,`mirror iframe posted ${bSyncs} sync(s) to the room (want 0)`);

      const bad=[...errsA,...errsB];
      check(bad.length===0,'no console/page errors on either device'+(bad.length?': '+bad.slice(0,5).join(' | '):''));
    }finally{await browser.close();}
  }finally{site.kill('SIGTERM');worker.kill('SIGTERM');}
}finally{
  // Leave docs/ as the remote build pointed at the deployed Worker (the committed edition).
  build('https://puzzle-workshop-rooms.puzzle-workshop-github-pages.workers.dev');
}
console.log(failures?`\n${failures} FAILURE(S)`:'\nALL INCREMANCER E2E CHECKS PASSED');
process.exit(failures?1:0);

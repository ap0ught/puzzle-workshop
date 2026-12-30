// Render SWF files to PNG by playing them in Ruffle under headless Chromium.
// Usage: node render-swff.mjs --out <dir> <file.swf | dir-with-swf>...
// Requires: npm install (playwright, @ruffle-rs/ruffle) + playwright's chromium.
import {chromium} from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const REPO=path.resolve(HERE,'..','..');

// Stage size comes from the SWF file header: zlib body, then an NRECT
// (5-bit count + four signed fields in 1/20-pixel units).
function stageSize(swfPath){
  const d=fs.readFileSync(swfPath);
  if(d.length<9)return{w:512,h:512};
  let body;
  try{body=zlib.inflateSync(d.subarray(8));}
  catch{body=d.subarray(8);}
  let pos=0;
  const bit=()=>{const v=(body[pos>>3]>>(7-(pos&7)))&1;pos++;return v;};
  const bits=n=>{let v=0;for(let i=0;i<n;i++)v=(v<<1)|bit();return v;};
  const sbits=n=>{const v=bits(n);return (n>0&&(v>>(n-1))&1)?v-(1<<n):v;};
  const nb=bits(5);
  const x0=sbits(nb),x1=sbits(nb),y0=sbits(nb),y1=sbits(nb);
  const w=Math.round((x1-x0)/20),h=Math.round((y1-y0)/20);
  return (w>0&&h>0&&w<=16384&&h<=16384)?{w,h}:{w:512,h:512};
}

function collectSwfFiles(args){
  const files=[];
  for(const a of args){
    const st=fs.statSync(a);
    if(st.isDirectory())files.push(...fs.readdirSync(a).filter(f=>f.toLowerCase().endsWith('.swf')).map(f=>path.join(a,f)));
    else files.push(path.resolve(a));
  }
  return files;
}

const MIME={'.swf':'application/x-shockwave-flash','.html':'text/html','.js':'text/javascript','.map':'application/json','.wasm':'application/wasm'};
function startServer(swfByKey){
  const ruffleRoot=path.join(REPO,'node_modules','@ruffle-rs','ruffle');
  const server=http.createServer((req,res)=>{
    try{
      const u=new URL(req.url,'http://localhost');
      if(u.pathname==='/render.html'){
        res.writeHead(200,{'content-type':'text/html'});
        return res.end(fs.readFileSync(path.join(HERE,'render.html')));
      }
      if(u.pathname.startsWith('/ruffle/')){
        const rel=decodeURIComponent(u.pathname.slice('/ruffle/'.length));
        const f=path.normalize(path.join(ruffleRoot,rel));
        if(!f.startsWith(ruffleRoot+path.sep)){res.writeHead(403);return res.end();}
        return fs.readFile(f,(e,buf)=>{
          if(e){res.writeHead(404);return res.end('ruffle asset missing: run npm install');}
          res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});
          res.end(buf);
        });
      }
      const name=decodeURIComponent(u.pathname.slice(1));
      const f=swfByKey.get(name);
      if(!f){res.writeHead(404);return res.end('unknown swf');}
      fs.readFile(f,(e,buf)=>{
        if(e){res.writeHead(500);return res.end();}
        res.writeHead(200,{'content-type':'application/x-shockwave-flash'});
        res.end(buf);
      });
    }catch{res.writeHead(500);res.end();}
  });
  return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));
}

const argv=process.argv.slice(2);
const outIdx=argv.indexOf('--out');
if(outIdx<0||outIdx+1>=argv.length){console.error('usage: node render-swff.mjs --out <dir> <swf|dir>...');process.exit(2);}
const outDir=path.resolve(argv[outIdx+1]);
const swfFiles=collectSwfFiles(argv.filter((a,i)=>a!=='--out'&&i!==outIdx+1));
if(swfFiles.length===0){console.error('no .swf files given');process.exit(2);}

const swfByKey=new Map(),keyOf=new Map();
for(const f of swfFiles){
  let key=path.basename(f);
  if(swfByKey.has(key))key=path.basename(path.dirname(f))+'-'+key;
  swfByKey.set(key,f);keyOf.set(f,key);
}

fs.mkdirSync(outDir,{recursive:true});
const server=await startServer(swfByKey);
const port=server.address().port;
const results=[];
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--force-color-profile=srgb','--hide-scrollbars']});
try{
  for(const f of swfFiles){
    const {w,h}=stageSize(f);
    const page=await browser.newPage();
    await page.setViewportSize({width:w,height:h});
    await page.goto(`http://127.0.0.1:${port}/render.html?file=/${encodeURIComponent(keyOf.get(f))}&w=${w}&h=${h}`,{waitUntil:'load',timeout:60000});
    let err=null;
    try{
      await page.waitForFunction(()=>window.__RUFFLE_READY__===true||window.__RUFFLE_ERROR__!==undefined,null,{timeout:60000});
    }catch{err='timeout waiting for Ruffle to render';}
    if(!err)err=await page.evaluate(()=>window.__RUFFLE_ERROR__);
    if(err){
      results.push({src:f,error:err});
      console.error(`FAIL ${f}: ${err}`);
      await page.close();
      continue;
    }
    // Freeze the timeline at frame 1: load() resolves once the first frame
    // is on the canvas, and suspend() stops the movie from advancing, so
    // captures of animated SWFs are deterministic across runs.
    await page.evaluate(() => {
      const p=document.querySelector('ruffle-player');
      if(p&&p.ruffle)p.ruffle().suspend();
    });
    await page.waitForTimeout(100);
    // Strip Ruffle's shadow-DOM UI overlays (hardware-acceleration notice,
    // unmute button, load bar) so the screenshot contains only the SWF.
    await page.evaluate(() => {
      const sr=document.querySelector('ruffle-player')?.shadowRoot;
      if(!sr)return;
      for(const id of['hardware-acceleration-modal','unmute-overlay']){
        sr.querySelector('#'+id)?.remove();
      }
      sr.querySelectorAll('.loadbar').forEach(el=>el.remove());
    });
    const outPath=path.join(outDir,path.basename(f).replace(/\.swf$/i,'')+'.png');
    await page.screenshot({path:outPath,clip:{x:0,y:0,width:w,height:h}});
    results.push({src:path.basename(f),out:path.relative(process.cwd(),outPath),width:w,height:h});
    console.log(`ok   ${path.basename(f)} ${w}x${h}`);
    await page.close();
  }
}catch(e){
  await browser.close();server.close();
  throw e;
}
await browser.close();
server.close();
fs.writeFileSync(path.join(outDir,'render-results.json'),JSON.stringify(results,null,2));
process.exit(results.some(r=>r.error)?1:0);

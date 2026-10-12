// Convert a curated set of Glitch (Tiny Speck) Flash assets into web-usable
// files: SWF -> PNG (Ruffle in headless Chromium), game_object XML -> JSON.
// Usage: node convert.mjs   (idempotent; skips downloads that already exist)
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const REPO=path.resolve(HERE,'..','..');
const WORK=path.join(HERE,'work');
const OUT=path.join(REPO,'public','assets','glitch');
const LOC_BASE='https://raw.githubusercontent.com/ap0ught/glitch-locations/master';
const OBJ_BASE='https://raw.githubusercontent.com/ap0ught/glitch-objects/master';

// Note: the compiled "location bundles" in glitch-location-swfs/ are
// containers (they embed dozens of sub-SWFs) and render as a bare stage
// standalone, so the pipeline converts the individual source sprites
// under source/<room>/ instead -- those are the actual visible artwork.
const assets=[
  // Firebog (volcanic) room sprites.
  ...['background','back_cave_texture','back_ground_1','back_ground_2','back_ground_3','background_bottletree_1','background_bottletree_2'].map(n=>({kind:'sprite',room:'firebog',name:n,src:`${LOC_BASE}/source/firebog/${n}.swf`,local:`swfs/firebog-${n}.swf`})),
  // Alpine (mountain) room cliff-face sprites.
  ...['cliff_face_bandaid_01a_al1','cliff_face_bandaid_02a','cliff_face_bandaid_topper_01a_al1'].map(n=>({kind:'sprite',room:'alpine',name:n,src:`${LOC_BASE}/source/alpine_landscape/${n}.swf`,local:`swfs/alpine-${n}.swf`})),
  // Game object definitions (player + data containers) as structured JSON.
  ...['PDOADP8FT3V22TI','BDOAES8FT3V22UJ','DDOADU8FT3V22TO','RIF58P0PC56371M'].map(n=>({kind:'object',name:n,src:`${OBJ_BASE}/${n}.xml`,local:`xmls/${n}.xml`})),
];

async function fetchAsset(a){
  const dest=path.join(WORK,a.local);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  if(fs.existsSync(dest)&&fs.statSync(dest).size>0)return;
  const res=await fetch(a.src);
  if(!res.ok)throw new Error(`${a.src}: HTTP ${res.status}`);
  fs.writeFileSync(dest,Buffer.from(await res.arrayBuffer()));
  console.log(`fetched ${a.local}`);
}

for(const a of assets)await fetchAsset(a);

const renderedDir=path.join(OUT,'rendered');
const objectsDir=path.join(OUT,'objects');
fs.mkdirSync(renderedDir,{recursive:true});
fs.mkdirSync(objectsDir,{recursive:true});

console.log('== rendering SWFs ==');
const swfFiles=assets.filter(a=>a.kind==='sprite').map(a=>path.join(WORK,a.local));
execFileSync(process.execPath,[path.join(HERE,'render-swff.mjs'),'--out',renderedDir,...swfFiles],{stdio:'inherit'});

console.log('== converting objects ==');
execFileSync(process.execPath,[path.join(HERE,'xml2json.mjs'),'--out',objectsDir,path.join(WORK,'xmls')],{stdio:'inherit'});

const renderResults=JSON.parse(fs.readFileSync(path.join(renderedDir,'render-results.json'),'utf8'));
const byName=new Map(renderResults.map(r=>[path.basename(r.src).replace(/\.swf$/i,''),r]));
const manifest={
  note:'Glitch (Tiny Speck) assets converted for web use. SWFs rendered with Ruffle 0.7.1 in headless Chromium; XML converted verbatim to JSON.',
  license:'Public domain (CC0 1.0 Universal), per the glitch-locations/glitch-objects repository notes.',
  entries:assets.map(a=>{
    const base=a.local.split('/').pop().replace(/\.(swf|xml)$/i,'');
    const e={kind:a.kind,name:a.name,source:a.src};
    if(a.kind==='object'){
      e.output=`objects/${a.name}.json`;
      try{e.label=JSON.parse(fs.readFileSync(path.join(objectsDir,a.name+'.json'),'utf8')).label;}catch{}
      return e;
    }
    const r=byName.get(base);
    if(!r)throw new Error(`no render result for ${a.name}`);
    if(r.error)throw new Error(`render failed for ${a.name}: ${r.error}`);
    e.room=a.room;
    e.output=`rendered/${base}.png`;
    e.stage={w:r.width,h:r.height};
    return e;
  }),
};
fs.writeFileSync(path.join(OUT,'manifest.json'),JSON.stringify(manifest,null,2));
console.log(`\nmanifest: ${path.relative(REPO,path.join(OUT,'manifest.json'))} (${manifest.entries.length} entries)`);

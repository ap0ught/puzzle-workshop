// Convert Glitch game_object/location XML (Tiny Speck export format) to JSON.
// Usage: node xml2json.mjs --out <dir> <file.xml | dir-with-xml>...
// Emits <basename>.json per input file, preserving the object hierarchy
// keyed by element id.
import fs from 'node:fs';
import path from 'node:path';

const ENTITIES={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};
function decode(s){
  return s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g,(m,e)=>{
    if(ENTITIES[m]!==undefined)return ENTITIES[m];
    if(e.startsWith('#x'))return String.fromCodePoint(parseInt(e.slice(2),16));
    if(e.startsWith('#'))return String.fromCodePoint(parseInt(e.slice(1),10));
    return m;
  });
}

function tokenize(xml){
  const tokens=[];
  const re=/<\/?([\w:]+)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while((m=re.exec(xml))){
    if(m[4]!==undefined){
      const t=m[4].trim();
      if(t)tokens.push({type:'text',value:decode(t)});
    }else{
      const attrs={};
      const ar=/([\w:.-]+)\s*=\s*"([^"]*)"/g;
      let am;
      while((am=ar.exec(m[2]||'')))attrs[am[1]]=decode(am[2]);
      tokens.push({type:m[0].startsWith('</')?'close':'open',name:m[1],attrs,self:m[3]==='/'});
    }
  }
  return tokens;
}

function parseNode(tokens,i){
  const open=tokens[i];
  let i2=i+1;
  const children=[];
  let text='';
  if(open.self)return[{tag:open.name,attrs:open.attrs,children,text},i2];
  while(i2<tokens.length){
    const t=tokens[i2];
    if(t.type==='close'){
      if(t.name!==open.name)throw new Error('mismatched close: '+t.name+' != '+open.name);
      return[{tag:open.name,attrs:open.attrs,children,text},i2+1];
    }
    if(t.type==='text'){text+=t.value;i2++;continue;}
    const[node,nx]=parseNode(tokens,i2);
    children.push(node);
    i2=nx;
  }
  throw new Error('unterminated <'+open.name+'>');
}

function parseScalar(s){
  if(s==='')return null;
  if(/^-?\d+$/.test(s))return parseInt(s,10);
  if(!isNaN(Number(s))&&isFinite(Number(s)))return Number(s);
  return s;
}

function toValue(node){
  switch(node.tag){
    case'game_object':{
      const o={...node.attrs};
      for(const c of node.children){
        const key=c.attrs.id||c.tag;
        o[key]=toValue(c);
      }
      return o;
    }
    case'object':{
      const o={};
      for(const c of node.children){
        const key=c.attrs.id||c.tag;
        if(key in o)throw new Error('duplicate id '+key);
        o[key]=toValue(c);
      }
      return o;
    }
    case'array':
    case'objrefs':
      return node.children.map(toValue);
    case'int':
      return parseInt(node.text,10);
    case'dbl':
      return parseFloat(node.text);
    case'str':
      return node.text;
    case'bool':
      return node.text==='1'||node.text==='true';
    case'null':
    case'undefined':
      return null;
    case'prop':{
      const v={value:parseScalar(node.text)};
      if(node.attrs.name)v.name=node.attrs.name;
      if(node.attrs.top!==undefined)v.top=parseInt(node.attrs.top,10);
      return v;
    }
    case'objref':
      return{tsid:node.attrs.tsid||null,label:node.attrs.label||null};
    case'delayed_call':{
      const v={...node.attrs};
      v.args=node.children.map(toValue);
      return v;
    }
    default:{
      const o={...node.attrs};
      for(const c of node.children)o[c.attrs.id||c.tag]=toValue(c);
      return o;
    }
  }
}

function convert(xmlText){
  const tokens=tokenize(xmlText);
  if(tokens.length===0)throw new Error('empty xml');
  const[root]=parseNode(tokens,0);
  return toValue(root);
}

const argv=process.argv.slice(2);
const outIdx=argv.indexOf('--out');
if(outIdx<0||outIdx+1>=argv.length){console.error('usage: node xml2json.mjs --out <dir> <xml|dir>...');process.exit(2);}
const outDir=path.resolve(argv[outIdx+1]);
const inputs=argv.filter((a,i)=>a!=='--out'&&i!==outIdx+1);
const files=[];
for(const a of inputs){
  const st=fs.statSync(a);
  if(st.isDirectory())files.push(...fs.readdirSync(a).filter(f=>f.toLowerCase().endsWith('.xml')).map(f=>path.join(a,f)));
  else files.push(path.resolve(a));
}
fs.mkdirSync(outDir,{recursive:true});
let failed=0;
for(const f of files){
  try{
    const json=convert(fs.readFileSync(f,'utf8'));
    const outPath=path.join(outDir,path.basename(f).replace(/\.xml$/i,'')+'.json');
    fs.writeFileSync(outPath,JSON.stringify(json,null,2));
    console.log(`ok   ${path.basename(f)} -> ${path.basename(outPath)}`);
  }catch(e){
    failed++;
    console.error(`FAIL ${path.basename(f)}: ${e.message}`);
  }
}
process.exit(failed?1:0);

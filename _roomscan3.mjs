import {chromium} from 'playwright';
import fs from 'node:fs';
const base='https://ap0ught.github.io/CAT422-glitch-location-viewer/';
const rooms=fs.readFileSync('/tmp/opencode/candidates.tsv','utf8').trim().split('\n').map(l=>{
  const p=l.split('\t'); return {th:p[0],id:p[1],label:p[2]};
});
const browser=await chromium.launch({args:['--force-color-profile=srgb']});
for(const r of rooms){
  const page=await browser.newPage({viewport:{width:1200,height:700}});
  const t0=Date.now();
  try{
    await page.goto(base+'?render=1&w=1600#/'+r.id,{waitUntil:'load',timeout:90000});
    await page.waitForFunction((rid)=>window.__RENDER_READY__===true && control.currentRoomId===rid,r.id,{timeout:180000});
    await page.waitForTimeout(500);
    const st=await page.evaluate(()=>({rw:window.__RENDER_W,rh:window.__RENDER_H,failed:Object.keys(control.failedImageLoad||{}).length}));
    await page.setViewportSize({width:st.rw+50,height:st.rh+50});
    await page.waitForTimeout(300);
    await page.screenshot({path:'/tmp/opencode/rooms/r1600-'+r.id+'.png',clip:{x:0,y:0,width:st.rw,height:st.rh}});
    console.log('ok    ['+r.th+'] '+r.id+' '+st.rw+'x'+st.rh+' failed='+st.failed+' '+Math.round((Date.now()-t0)/1000)+'s');
  }catch(e){
    console.log('FAIL  ['+r.th+'] '+r.id+' '+String(e).slice(0,90)+'  '+base+'?render=1&w=1600#/'+r.id);
  }
  await page.close();
}
await browser.close();
console.log('done');

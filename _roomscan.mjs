import {chromium} from 'playwright';
import fs from 'node:fs';
const rooms=fs.readFileSync('/tmp/opencode/candidates.tsv','utf8').trim().split('\n').map(l=>{
  const [th,id,label]=l.split('\t');
  return {th,id,label, url:'http://127.0.0.1:8901/#/'+id};
});
const browser=await chromium.launch({args:['--force-color-profile=srgb']});
for(const r of rooms){
  const page=await browser.newPage({viewport:{width:1200,height:700}});
  const t0=Date.now();
  try{
    await page.goto(r.url,{waitUntil:'load',timeout:60000});
    await page.waitForFunction((rid)=>window.control && control.currentRoomId===rid && control.currentImageCount===0 && control.layerQueue.length===0,r.id,{timeout:90000});
    await page.waitForTimeout(400);
    const failed=await page.evaluate(()=>Object.keys(control.failedImageLoad||{}).length);
    await page.locator('.stage').screenshot({path:'/tmp/opencode/rooms/'+r.id+'.png'});
    console.log('ok    ['+r.th+'] '+r.id+' failed='+failed+' '+Math.round((Date.now()-t0)/1000)+'s  '+r.url);
  }catch(e){
    console.log('FAIL  ['+r.th+'] '+r.id+' '+String(e).slice(0,90)+'  '+r.url);
  }
  await page.close();
}
await browser.close();
console.log('done');

import {chromium} from 'playwright';
const ids=[
 ['snow','GHV7LLAAIDB35G2'],['water','GHV1BIOIL142P25'],['industrial','GM413SQ6LRN58'],['industrial','GA9R4OR505F3PSL'],
 ['fire_dark','GDOE67MFL6E2FBR'],['fire_dark','GTJ102C4FFQ1Q6O'],['fire_dark','GA524M0OMOE2OGT'],
 ['generic','GA9UCEFP7LD3523'],['generic','GIFJBNJ589E2BNK'],['generic','GDOSHD9J6NT2HUJ']
];
const base='https://ap0ught.github.io/CAT422-glitch-location-viewer/';
const browser=await chromium.launch({args:['--force-color-profile=srgb']});
for(const [th,id] of ids){
  const url=base+'#/'+id;
  const page=await browser.newPage({viewport:{width:1200,height:700}});
  const t0=Date.now();
  try{
    await page.goto(url,{waitUntil:'load',timeout:90000});
    await page.waitForFunction((rid)=>window.control && control.currentRoomId===rid && control.currentImageCount===0 && control.layerQueue.length===0,id,{timeout:180000});
    await page.waitForTimeout(400);
    const failed=await page.evaluate(()=>Object.keys(control.failedImageLoad||{}).length);
    await page.locator('.stage').screenshot({path:'/tmp/opencode/rooms/'+id+'.png'});
    console.log('ok    ['+th+'] '+id+' failed='+failed+' '+Math.round((Date.now()-t0)/1000)+'s  '+url);
  }catch(e){
    console.log('FAIL  ['+th+'] '+id+' '+String(e).slice(0,90)+'  '+url);
  }
  await page.close();
}
await browser.close();
console.log('done');

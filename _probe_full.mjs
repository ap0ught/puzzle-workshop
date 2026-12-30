import {chromium} from 'playwright';
const browser=await chromium.launch({args:['--force-color-profile=srgb']});
const page=await browser.newPage({viewport:{width:1200,height:700}});
page.on('pageerror',e=>console.log('PAGEERROR:',String(e).slice(0,300)));
page.on('console',m=>{if(m.type()==='error')console.log('console.error:',m.text().slice(0,150));});
await page.goto('http://127.0.0.1:8901/?render=1#/GIFPD818SEI26JR',{waitUntil:'load',timeout:60000});
for(let i=1;i<=5;i++){
  await page.waitForTimeout(4000);
  const st=await page.evaluate(()=>({
    ready:window.__RENDER_READY__, rw:window.__RENDER_W, rh:window.__RENDER_H,
    room:control&&control.currentRoomId, cur:control&&control.currentImageCount, max:control&&control.maxImageCount,
    layers:control&&control.layerQueue.length,
    renderMode:control&&control.renderMode, scale:control&&control.renderScale
  })).catch(e=>({err:String(e).slice(0,100)}));
  console.log('t='+(i*4)+'s',JSON.stringify(st));
  if(st.ready) break;
}
await browser.close();

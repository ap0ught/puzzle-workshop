import {chromium} from 'playwright';
const SITE='http://127.0.0.1:5173';
const browser=await chromium.launch();
async function run(label){
  const page=await (await browser.newContext()).newPage();
  const log=(...a)=>console.log('['+label+']',...a);
  const bad=[];
  page.on('response',async res=>{if(res.url().includes('/api/room')&&res.status()>=400){let t='';try{t=(await res.text()).slice(0,100);}catch{}bad.push(res.status()+' '+res.url().replace(SITE,'')+' -> '+t);}});
  await page.goto(SITE);
  await page.fill('input[placeholder="Player name"]','Ada');
  await page.click('button:has-text("Create a room")');
  await page.waitForSelector('.room', {timeout: 15000});
  await page.waitForTimeout(400);
  // pick up two pipes
  for(let i=0;i<2;i++){const b=await page.$('.pickup.pipe');if(b){await b.click();await page.waitForTimeout(350);}}
  const carried1=await page.$$eval('.inventory .slots .filled',e=>e.length).catch(()=>-1);
  // open waterworks
  const st=await page.$$('.station');await st[0].click();
  await page.waitForTimeout(900);
  const toast=(await page.textContent('.toast').catch(()=>''))||'';
  const boardFilled=await page.$$eval('.puzzleGrid [class*="filled"], .grid [class*="filled"]',e=>e.length).catch(()=>-1);
  log('carried after pickup:',carried1,'| toast:',JSON.stringify(toast),'| errors:',bad.length?bad:'none');
  await page.context().close();
}
for(let i=0;i<3;i++)await run('run'+i);
await browser.close();

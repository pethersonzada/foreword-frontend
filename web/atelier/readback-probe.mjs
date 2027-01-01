// Standalone A/B probe: same frames, mouth values, resolution and JPEG bytes.
// Warm all treatments, then alternate their order to avoid claiming a cold-start win.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
const source=JSON.parse(await fs.readFile(process.argv[2]??'atelier/sample.json','utf8'));
const server=await createServer({server:{host:'127.0.0.1',port:4198,strictPort:true,hmr:false,watch:null}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:720,height:1280},deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:4198/atelier/index.html');
  await page.waitForFunction(()=>Boolean(window.Atelier));
  const result=await page.evaluate(async source=>{
    await window.Atelier.create(source,{architecture:'hybrid',width:720,height:1280,backend:'webgl'});
    const engine=window.atelier;
    const requests=Array.from({length:24},(_,i)=>({frame:Math.floor(i*(engine.length-1)/23),mouth:i%3/2}));
    async function run(method,mounted,size){
      if(mounted)document.body.replaceChildren(engine.canvas);
      else engine.canvas.remove();
      const start=performance.now(), images=[];
      for(let i=0;i<requests.length;i+=size){
        const batch=await engine.captureBatch(requests.slice(i,i+size),{type:'image/jpeg',method});
        images.push(...batch.items.map(item=>item.image));
      }
      return {ms:performance.now()-start,images};
    }
    const variants=[['canvas',true,4],['canvas',false,4],['pbo',false,8]];
    const warm=await run(...variants[0]);
    const results=[];
    for(const order of [variants,[...variants].reverse()]){
      for(const variant of order){
        const measured=await run(...variant);
        results.push({method:variant[0],mounted:variant[1],size:variant[2],ms:measured.ms,exact:measured.images.every((image,i)=>image===warm.images[i])});
      }
    }
    engine.dispose();
    return {frames:requests.length,results};
  },source);
  console.log(JSON.stringify(result));
  assert.ok(result.results.every(x=>x.exact),'Capture changed JPEG bytes');
}finally{await browser?.close();await server.close();}

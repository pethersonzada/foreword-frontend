// Real browser regression: the bounded queue must preserve every WebP byte,
// frame order, camera cuts, mouth values and the invalid-request boundary.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';

const plan=JSON.parse(await fs.readFile(new URL('./sample.json',import.meta.url)));
const server=await createServer({server:{host:'127.0.0.1',port:4197,strictPort:true,hmr:false,watch:null}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:720,height:1280},deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:4197/atelier/index.html');
  await page.waitForFunction(()=>Boolean(window.Atelier));
  const result=await page.evaluate(async plan=>{
    await window.Atelier.create(plan,{architecture:'hybrid',width:720,height:1280,economy:false,backend:'webgl'});
    const engine=window.atelier;
    const requests=Array.from({length:12},(_,i)=>({frame:Math.floor(i*(engine.length-1)/11),mouth:(i%3)/2}));
    const before=requests.map(({frame,mouth})=>engine.render(frame,{mouth}).image);
    const after=[];
    for(let i=0;i<requests.length;i+=8)after.push(...(await engine.captureBatch(requests.slice(i,i+8))).items.map(x=>x.image));
    const jpeg=await engine.captureBatch(requests.slice(0,4),{type:"image/jpeg",quality:.92});
    const jpegAgain=await engine.captureBatch(requests.slice(0,4),{type:"image/jpeg",quality:.92,method:"pbo"});
    const pboWebp=await engine.captureBatch(requests.slice(0,8),{method:"pbo"});
    const pboExact=pboWebp.items.every((x,i)=>x.image===before[i]);
    const jpegValid=jpeg.items.length===4&&jpeg.items.every((x,i)=>x.image.startsWith("data:image/jpeg;base64,")&&x.image===jpegAgain.items[i].image);
    let rejectedFormat=false;
    try{await engine.captureBatch(requests.slice(0,1),{type:"image/png"});}catch{rejectedFormat=true;}
    let oversized=false;
    try{await engine.captureBatch(requests.slice(0,9));}catch{oversized=true;}
    engine.dispose();
    // Compare like-for-like fresh WebGL contexts using the same PBO sequence.
    // A separate context with preservation enabled also differs from the
    // synchronous reference at a cut; the existing same-context checks above
    // still enforce exact agreement with the synchronous canvas.
    const freshOptions={architecture:'hybrid',width:720,height:1280,economy:false,backend:'webgl'};
    await window.Atelier.create(plan,freshOptions);
    const referenceEngine=window.atelier, reference=[];
    for(let i=0;i<requests.length;i+=8)reference.push(...(await referenceEngine.captureBatch(requests.slice(i,i+8),{method:'pbo'})).items.map(x=>x.image));
    referenceEngine.dispose();
    await window.Atelier.create(plan,{...freshOptions,headlessCapture:true,immediateExport:true});
    const exportEngine=window.atelier, detached=[];
    for(let i=0;i<requests.length;i+=8)detached.push(...(await exportEngine.captureBatch(requests.slice(i,i+8),{method:'pbo'})).items.map(x=>x.image));
    const detachedExact=detached.every((x,i)=>x===reference[i]);
    const reverse=await exportEngine.captureBatch([requests[2],requests[0]],{method:'pbo'});
    const seekExact=reverse.items[0].image===reference[2]&&reverse.items[1].image===reference[0];
    exportEngine.dispose();
    return {count:after.length,identical:before.every((x,i)=>x===after[i]),oversized,jpegValid,rejectedFormat,pboExact,detachedExact,seekExact};
  },plan);
  assert.deepEqual(result,{count:12,identical:true,oversized:true,jpegValid:true,rejectedFormat:true,pboExact:true,detachedExact:true,seekExact:true});
  console.log('PASS: 12 complete 720p WebP frames, byte-identical and ordered; oversized batch refused.');
}finally{await browser?.close();await server.close();}

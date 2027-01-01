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
    return {count:after.length,identical:before.every((x,i)=>x===after[i]),oversized,jpegValid,rejectedFormat,pboExact};
  },plan);
  assert.deepEqual(result,{count:12,identical:true,oversized:true,jpegValid:true,rejectedFormat:true,pboExact:true});
  console.log('PASS: 12 complete 720p WebP frames, byte-identical and ordered; oversized batch refused.');
}finally{await browser?.close();await server.close();}

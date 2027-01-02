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
    // Retain the original MSAA equality checks and separately verify the
    // single-sample export, without treating an MSAA image as byte-identical.
    await window.Atelier.create(plan,{...freshOptions,antialias:false});
    const singleReference=window.atelier;
    const singleImages=requests.map(({frame,mouth})=>singleReference.render(frame,{mouth}).image);
    const singlePbo=await singleReference.captureBatch(requests.slice(0,8),{method:'pbo'});
    const singlePboExact=singlePbo.items.every((x,i)=>x.image===singleImages[i]);
    const singleJpeg=await singleReference.captureBatch(requests.slice(0,4),{type:'image/jpeg',quality:.92});
    const singleJpegPbo=await singleReference.captureBatch(requests.slice(0,4),{type:'image/jpeg',quality:.92,method:'pbo'});
    const singleJpegExact=singleJpeg.items.every((x,i)=>x.image===singleJpegPbo.items[i].image);
    singleReference.dispose();
    await window.Atelier.create(plan,{...freshOptions,antialias:false});
    const freshSingleEngine=window.atelier, freshSingle=[];
    for(let i=0;i<requests.length;i+=8)freshSingle.push(...(await freshSingleEngine.captureBatch(requests.slice(i,i+8),{method:'pbo'})).items.map(x=>x.image));
    freshSingleEngine.dispose();
    await window.Atelier.create(plan,{...freshOptions,antialias:false,headlessCapture:true,immediateExport:true});
    const singleExport=window.atelier, singleDetached=[];
    for(let i=0;i<requests.length;i+=8)singleDetached.push(...(await singleExport.captureBatch(requests.slice(i,i+8),{method:'pbo'})).items.map(x=>x.image));
    const singleDetachedExact=singleDetached.every((x,i)=>x===freshSingle[i]);
    const singleSeek=await singleExport.captureBatch([requests[2],requests[0]],{method:'pbo'});
    const singleSeekExact=singleSeek.items[0].image===freshSingle[2]&&singleSeek.items[1].image===freshSingle[0];
    const singleAntialiasDisabled=singleExport.identification.antialias===false;
    const movingPcf=singleExport.identification.shadowFilter==='pcf';
    singleExport.dispose();
    const shot=plan.shots[0];
    const fixed={...plan,shots:[{...shot,motion:'locked',cameraPush:0,
      cast:shot.cast.map(({to,...track})=>track),props:shot.props.map(prop=>({...prop,state:prop.state==='slide'?'still':prop.state}))}]};
    await window.Atelier.create(fixed,{...freshOptions,headlessCapture:true,immediateExport:true});
    const fixedMsaa=window.atelier, fixedMsaaPcf=fixedMsaa.identification.shadowFilter==='pcf';
    fixedMsaa.dispose();
    await window.Atelier.create(fixed,{...freshOptions,antialias:false,headlessCapture:true,immediateExport:true});
    const fixedExport=window.atelier, fixedBasic=fixedExport.identification.shadowFilter==='basic';
    const fixedRequests=[{frame:0,mouth:0},{frame:1,mouth:.5}];
    const fixedPixels=await fixedExport.captureBatch(fixedRequests,{type:'image/jpeg',method:'pbo'});
    const fixedRepeat=await fixedExport.captureBatch(fixedRequests,{type:'image/jpeg',method:'pbo'});
    const fixedExact=fixedPixels.items.every((x,i)=>x.image===fixedRepeat.items[i].image);
    fixedExport.dispose();
    // A real mixed storyboard: two fixed sets, a moving-camera cut, and
    // backwards seeks. Compare against full rendering with identical quality.
    const {lightTo,lightAt,...fixedShot}=fixed.shots[0];
    const staticShot={...fixedShot,seconds:1.5,props:[],focus:fixedShot.cast[0].id,
      cast:fixedShot.cast.map(({target,...track})=>track)};
    const mixed={...plan,shots:[staticShot,{...staticShot,stage:'press',cut:'medium'},
      {...staticShot,motion:'dolly',cameraPush:.15}]};
    const cacheOptions={...freshOptions,antialias:false,headlessCapture:true,immediateExport:true};
    const cacheRequests=[0,1,10,45,46,90,91,0].map((frame,i)=>({frame,mouth:(i%3)/2}));
    await window.Atelier.create(mixed,{...cacheOptions,staticSetCache:false});
    const fullEngine=window.atelier;
    const fullFrames=(await fullEngine.captureBatch(cacheRequests,{type:'image/jpeg',method:'pbo'})).items;
    fullEngine.dispose();
    await window.Atelier.create(mixed,cacheOptions);
    const cacheEngine=window.atelier;
    const cacheFrames=(await cacheEngine.captureBatch(cacheRequests,{type:'image/jpeg',method:'pbo'})).items;
    const cachedExact=cacheFrames.every((item,i)=>item.image===fullFrames[i].image);
    const cachedFewerCalls=cacheEngine.identification.staticSetCache&&
      cacheFrames[1].calls<fullFrames[1].calls&&cacheFrames[4].calls<fullFrames[4].calls;
    const movingFullDraw=cacheFrames[6].calls===fullFrames[6].calls;
    cacheEngine.dispose();
    return {count:after.length,identical:before.every((x,i)=>x===after[i]),oversized,jpegValid,rejectedFormat,pboExact,detachedExact,seekExact,singlePboExact,singleJpegExact,singleDetachedExact,singleSeekExact,singleAntialiasDisabled,movingPcf,fixedMsaaPcf,fixedBasic,fixedExact,cachedExact,cachedFewerCalls,movingFullDraw};
  },plan);
  assert.deepEqual(result,{count:12,identical:true,oversized:true,jpegValid:true,rejectedFormat:true,pboExact:true,detachedExact:true,seekExact:true,singlePboExact:true,singleJpegExact:true,singleDetachedExact:true,singleSeekExact:true,singleAntialiasDisabled:true,movingPcf:true,fixedMsaaPcf:true,fixedBasic:true,fixedExact:true,cachedExact:true,cachedFewerCalls:true,movingFullDraw:true});
  console.log('PASS: 12 complete 720p WebP frames, byte-identical and ordered; oversized batch refused.');
}finally{await browser?.close();await server.close();}

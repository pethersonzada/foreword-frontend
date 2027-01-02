import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {compilePlan} from './plan.js';
import {orderedCaptureBatches} from './capture-pipeline.mjs';

const requestedEnvironment=process.env.ATELIER_EXECUTION_ENV;
const executionEnvironment=process.env.GITHUB_ACTIONS==='true'?'ci':
  ['ci','oracle','optimized'].includes(requestedEnvironment)?requestedEnvironment:'local';
const local=process.env.ATELIER_OUTPUT??'../atelier-artifacts';
const modes=process.env.ATELIER_MODE?.split(',')??['cutout','volume','hybrid'];
const width=Number(process.env.ATELIER_WIDTH??432);
const height=width*16/9;
const project=process.argv[2]??'atelier/sample.json';
const source=JSON.parse(await fs.readFile(project,'utf8'));
const name=path.basename(project,'.json');
const plan=compilePlan(source);
const stills=process.argv.includes('--stills');
// Keep detailed timer-query diagnostics opt-in. Production uses bounded async
// capture of the same encoded snapshots, without changing resolution or encoder settings.
const measureGpu=process.env.ATELIER_MEASURE_GPU!=='0';
const captureCodec=process.env.ATELIER_CAPTURE_CODEC??"jpeg";
assert.ok(["jpeg","webp"].includes(captureCodec),"Codec de captura inválido");
const captureType=captureCodec==="jpeg"?"image/jpeg":"image/webp";
const captureMethod=process.env.ATELIER_READBACK??(!measureGpu&&width===720&&process.env.ATELIER_BACKEND!=='webgpu'?'pbo':'canvas');
assert.ok(["canvas","pbo"].includes(captureMethod),"Método de captura inválido");
await fs.mkdir(local,{recursive:true});
const port=Number(process.env.ATELIER_PORT??4194);
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false,watch:null}});
await server.listen();
const args=process.env.ATELIER_GPU==='1'?
  ['--enable-unsafe-webgpu','--use-angle=vulkan','--disable-vulkan-surface','--disable-dev-shm-usage','--no-sandbox']:
  ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'];
const browser=await chromium.launch({executablePath:process.env.CINEMA_CHROMIUM,args});
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]??null;
try{
  for(const architecture of modes){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+port+'/atelier/index.html');
    await page.waitForFunction(()=>Boolean(window.Atelier));
    const immediateExport=!measureGpu&&captureMethod==='pbo';
    // Software rasterization pays the full MSAA cost on the CPU. Only the
    // detached PBO export uses single-sample rasterization; preview and GPU
    // exports retain antialiasing, the Cinema resolution and PCF shadows.
    const headlessCapture=process.env.ATELIER_HEADLESS_CAPTURE===undefined?immediateExport:process.env.ATELIER_HEADLESS_CAPTURE==='1';
    const softwareExport=architecture==='hybrid'&&width===720&&immediateExport&&headlessCapture&&process.env.ATELIER_GPU!=='1';
    const options={architecture,width,height,antialias:!softwareExport,headlessCapture,economy:process.env.ATELIER_ECONOMY==='1',backend:process.env.ATELIER_BACKEND??'webgl',immediateExport};
    const launch=await page.evaluate(([project,options])=>window.Atelier.create(project,options),[source,options]);
    assert.equal(launch.length,plan.frames);
    if(process.env.ATELIER_GPU==='1'){
      const text=JSON.stringify(launch.identification);
      assert.match(text,/nvidia|tesla/i);
      assert.doesNotMatch(text,/swiftshader|llvmpipe|lavapipe|software|fallback/i);
    }
    console.log(`AVC_DIAGNOSTIC environment kind=${executionEnvironment} cpus=${os.availableParallelism()} memory_mib=${Math.round(os.totalmem()/1048576)}`);
    const vid=path.join(local,name+'-'+architecture);
    const timelineFile=path.join(path.dirname(project),name+'.voice.json');
    const speech=await fs.readFile(timelineFile,'utf8').then(JSON.parse).catch(()=>[]);
    const begun=performance.now();
    console.log(`AVC_RENDER frames_start total=${plan.frames}`);
    let child,finished,encoderStarted=0,encoderFrame=0,encoderMediaUs=0;
    if(!stills){
      encoderStarted=performance.now();
      child=spawn('ffmpeg',['-v','error','-progress','pipe:3','-nostats','-y','-f','image2pipe','-framerate','30','-c:v',captureCodec==='jpeg'?'mjpeg':'webp','-i','pipe:0',
        '-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',vid+'-image.mp4'],
        {stdio:['pipe','ignore','inherit','pipe']});
      finished=once(child,'close');child.stdin.on('error',()=>{});
      let progressBuffer='';
      child.stdio[3].setEncoding('utf8').on('data',chunk=>{
        progressBuffer+=chunk;
        const lines=progressBuffer.split('\n');progressBuffer=lines.pop();
        for(const line of lines){
          if(/^frame=\d+$/.test(line))encoderFrame=Number(line.slice(6));
          if(/^out_time_us=\d+$/.test(line))encoderMediaUs=Number(line.slice(12));
        }
      });
    }
    const metrics=[],saved=[];
    const keyframes=new Set(plan.shots.flatMap(shot=>[.19,.53,.81].map(t=>Math.min(shot.end-1,shot.first+Math.floor(t*(shot.end-shot.first))))));
    const frames=stills?[...keyframes]:Array.from({length:plan.frames},(_,i)=>i);
    let transferMs=0,encoderDrainMs=0,captureBatchMs=0,nodeCopyMs=0,producerWaitMs=0,evidenceWriteMs=0;
    const sum=key=>metrics.reduce((total,m)=>total+(m[key]??0),0);
    console.log(`AVC_RENDER capture_start codec=${captureCodec} width=${width} height=${height} frames=${frames.length}`);
    const mouthByFrame=new Float64Array(plan.frames);
    for(const clip of speech){
      const start=Math.max(0,Math.ceil(clip.first*30));
      const end=Math.min(plan.frames,Math.ceil(clip.last*30));
      for(let frame=start;frame<end;frame++)mouthByFrame[frame]=clip.mouth[Math.floor((frame/30-clip.first)*30)]??0;
    }
    const frameRequest=frame=>{
      return {frame,mouth:mouthByFrame[frame]};
    };
    const feature=async frame=>page.evaluate(({frame,mouth,measureGpu,type})=>
      window.atelier.render(frame,{mouth,measureGpu,type}),{...frameRequest(frame),measureGpu,type:captureType});
    const repeat=frames[Math.floor(frames.length/3)];
    let repeatCapture;
    const batchSize=measureGpu?1:captureMethod==='pbo'?8:4;
    let lastProgress=performance.now();
    const capture=async group=>{
      const from=performance.now();
      let items,browserElapsedMs;
      if(measureGpu){
        const data=await feature(group[0]);
        items=[data];browserElapsedMs=data.poseMs+data.submitMs+data.readbackMs;
      }else{
        const result=await page.evaluate(({requests,type,method})=>window.atelier.captureBatch(requests,{type,quality:.92,method}),{requests:group.map(frameRequest),type:captureType,method:captureMethod});
        items=result.items;browserElapsedMs=result.elapsedMs;
      }
      assert.equal(items.length,group.length);
      return {group,items,browserElapsedMs,remoteMs:Math.max(0,performance.now()-from-browserElapsedMs)};
    };
    try{
      for await(const {group,items,browserElapsedMs,remoteMs,waitMs} of orderedCaptureBatches(frames,batchSize,capture)){
        captureBatchMs+=browserElapsedMs;
        transferMs+=remoteMs;
        producerWaitMs+=waitMs;
        let needsDrain=false;
        for(const [i,{image,...data}] of items.entries()){
          const f=group[i];
          assert.ok(image.startsWith('data:'+captureType+';base64,'),'Captura inválida');
          if(f===repeat)repeatCapture=image;
          const copying=performance.now();
          const bytes=Buffer.from(image.slice(image.indexOf(',')+1),'base64');
          nodeCopyMs+=performance.now()-copying;
          if(bytes.length===0)throw Error("Quadro codificado vazio");
          metrics.push(data);
          if(keyframes.has(f)){
            const full=vid+'-frame-'+String(f).padStart(4,'0')+(captureCodec==='jpeg'?'.jpg':'.webp');
            const writing=performance.now();
            await fs.writeFile(full,bytes);saved.push(path.basename(full));
            evidenceWriteMs+=performance.now()-writing;
          }
          if(child&&!child.stdin.write(bytes))needsDrain=true;
          // Bound queued bytes to one batch; let Chromium draw the next batch
          // while the encoder consumes this one. Wait before reporting progress.
          if(i===items.length-1||metrics.length%30===0){
            if(needsDrain&&child.stdin.writableNeedDrain){
              const then=performance.now();
              await once(child.stdin,'drain');
              encoderDrainMs+=performance.now()-then;
            }
            needsDrain=false;
          }
          if(metrics.length%30===0||metrics.length===frames.length){
            const now=performance.now();
            console.log(`AVC_RENDER frames_progress done=${metrics.length} total=${frames.length} elapsed_ms=${Math.round(now-begun)} drain_ms=${Math.round(encoderDrainMs)}`);
            console.log(`AVC_DIAGNOSTIC pipeline done=${metrics.length} capture_ms=${Math.round(captureBatchMs)} pose_ms=${Math.round(sum('poseMs'))} submit_ms=${Math.round(sum('submitMs'))} snapshot_ms=${Math.round(sum('snapshotMs'))} issue_ms=${Math.round(sum('issueMs'))} fence_ms=${Math.round(sum('fenceWaitMs'))} pixel_copy_ms=${Math.round(sum('pixelCopyMs'))} callback_ms=${Math.round(sum('blobCallbackMs'))} serialize_ms=${Math.round(sum('serializeMs'))} ipc_ms=${Math.round(transferMs)} copy_ms=${Math.round(nodeCopyMs)} wait_ms=${Math.round(producerWaitMs)} drain_ms=${Math.round(encoderDrainMs)} encoder_frames=${encoderFrame} encoder_media_us=${encoderMediaUs} delta_ms=${Math.round(now-lastProgress)}`);
            console.log(`AVC_DIAGNOSTIC graphics done=${metrics.length} scene_submit_ms=${Math.round(sum('sceneSubmitMs'))} shadow_submit_ms=${Math.round(sum('shadowSubmitMs'))} scene_calls=${sum('calls')} shadow_calls=${sum('shadowCalls')} scene_triangles=${sum('triangles')} shadow_triangles=${sum('shadowTriangles')} fence_polls=${sum('fencePolls')}`);
            lastProgress=now;
          }
        }
      }
      const captureOne=async frame=>(await page.evaluate(({request,type})=>window.atelier.captureBatch([request],{type,quality:.92}),{request:frameRequest(frame),type:captureType})).items[0].image;
      const before=await captureOne(repeat);
      assert.equal(before,repeatCapture,'Captura em lote alterou os pixels');
      await page.evaluate(({frame,mouth})=>window.atelier.render(frame,{mouth,capture:false}),frameRequest(frames.at(-1)));
      assert.equal(await captureOne(repeat),before,'Busca fora de ordem mudou os pixels');
    }finally{child?.stdin.end();}
    const flush=performance.now();
    if(finished)assert.equal((await finished)[0],0);
    const encoderFlushMs=performance.now()-flush;
    const encoderWallMs=encoderStarted?performance.now()-encoderStarted:0;
    console.log(`AVC_RENDER encoder_done elapsed_ms=${Math.round(encoderFlushMs)}`);
    assert.deepEqual(errors,[]);
    const elapsedMs=performance.now()-begun;
    if(!stills){
      const total=plan.frames/30;
      const prevalidated=process.env.ATELIER_PREVALIDATED_AUDIO==='1';
      const audio=path.join(path.dirname(project),name+(prevalidated?'.m4a':'.wav'));
      const audioExists=await fs.access(audio).then(()=>true,()=>false);
      if(prevalidated)assert.ok(audioExists,'Prevalidated audio missing');
      const mux=performance.now();
      const input=audioExists?['-i',audio]:['-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000'];
      execFileSync('ffmpeg',['-v','error','-y','-i',vid+'-image.mp4',...input,'-t',String(total),
        '-map','0:v:0','-map','1:a:0','-c:v','copy',...(prevalidated?['-c:a','copy']:['-c:a','aac','-b:a','160k']),'-movflags','+faststart',vid+'.mp4']);
      const muxMs=performance.now()-mux;
      console.log(`AVC_RENDER mux_done elapsed_ms=${Math.round(muxMs)}`);
      await fs.unlink(vid+'-image.mp4');
      const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',vid+'.mp4']));
      assert.equal(Number(info.streams[0].nb_frames),plan.frames);
      assert.equal(info.streams[0].avg_frame_rate,'30/1');
      assert.equal(info.streams[0].codec_name,'h264');
      assert.equal(info.streams[1].codec_name,'aac');
      assert.ok(Math.abs(Number(info.streams[1].duration)-total)<.05);
      execFileSync('ffmpeg',['-v','error','-xerror','-i',vid+'.mp4','-f','null','-']);
      await fs.writeFile(vid+'-ffprobe.json',JSON.stringify({muxMs,info},null,2));
    }
    const report={architecture,width,height,executionEnvironment,cpus:os.availableParallelism(),memoryMiB:Math.round(os.totalmem()/1048576),sceneSubmitTotalMs:sum('sceneSubmitMs'),shadowSubmitTotalMs:sum('shadowSubmitMs'),sceneCalls:sum('calls'),shadowCalls:sum('shadowCalls'),sceneTriangles:sum('triangles'),shadowTriangles:sum('shadowTriangles'),fencePolls:sum('fencePolls'),frames:metrics.length,captureCodec,captureMethod,captureBatchMs,identification:launch.identification,elapsedMs,transferMs,
      encoderDrainMs,encoderFlushMs,encoderWallMs,encoderFrame,encoderMediaUs,nodeCopyMs,producerWaitMs,evidenceWriteMs,poseTotalMs:sum('poseMs'),submitTotalMs:sum('submitMs'),snapshotTotalMs:sum('snapshotMs'),issueTotalMs:sum('issueMs'),fenceWaitTotalMs:sum('fenceWaitMs'),pixelCopyTotalMs:sum('pixelCopyMs'),blobCallbackTotalMs:sum('blobCallbackMs'),serializeTotalMs:sum('serializeMs'),poseMedianMs:median(metrics.map(m=>m.poseMs)),
      submitMedianMs:median(metrics.map(m=>m.submitMs)),readbackAndWebpMedianMs:median(metrics.map(m=>m.readbackMs)),
      rasterGpuMedianMs:measureGpu?median(metrics.map(m=>m.rasterGpuMs).filter(Number.isFinite)):null,contactMax:Math.max(...metrics.map(m=>m.contact)),
      callsMax:Math.max(...metrics.map(m=>m.calls)),trianglesMax:Math.max(...metrics.map(m=>m.triangles)),saved};
    console.log(`AVC_RENDER capture codec=${captureCodec} elapsed_ms=${Math.round(captureBatchMs)} frames=${metrics.length}`);
    console.log(`AVC_RENDER metrics pose_ms=${Math.round(report.poseMedianMs??0)} submit_ms=${Math.round(report.submitMedianMs??0)} readback_ms=${Math.round(report.readbackAndWebpMedianMs??0)} transfer_ms=${Math.round(report.transferMs)} drain_ms=${Math.round(report.encoderDrainMs)}`);
    await fs.writeFile(vid+(stills?'-stills':'')+'-metrics.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
    await page.close();
  }
}finally{await browser.close();await server.close();}

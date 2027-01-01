// Real synth with a reviewed, predownloaded checkpoint. Never publishes model weights.
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

assert.ok(process.env.AVC_PIPER_TEST_ASSETS,'Local reviewed voice assets required');
const assets=path.resolve(process.env.AVC_PIPER_TEST_ASSETS);
const names=['pt_BR-faber-medium.onnx','pt_BR-faber-medium.onnx.json'];
const prefix='https://huggingface.co/rhasspy/piper-voices/resolve/787e2bde51f316fdd6727dbe37b765f37c766413/pt/pt_BR/faber/medium/';
const base='http://127.0.0.1:4198';
const server=await createServer({server:{host:'127.0.0.1',port:4198,strictPort:true,hmr:false,watch:null},
  plugins:[{name:'isolated-voice-test',configureServer(s){
    s.middlewares.use('/voice-test',(_,res)=>{res.setHeader('Content-Type','text/html');res.end('<html><body>Voice test</body></html>');});
    s.middlewares.use('/test-models',async(req,res)=>{
      const name=req.url.slice(1);
      if(!names.includes(name)){res.statusCode=404;res.end();return;}
      const file=path.join(assets,name);
      res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Length',(await stat(file)).size);
      res.setHeader('Access-Control-Allow-Origin','*');createReadStream(file).pipe(res);
    });
  }}]});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({args:['--disable-dev-shm-usage']});
  for(const corrupt of [true,false]){
    const context=await browser.newContext();
    try{
      await context.route('https://huggingface.co/**',async route=>{
        const url=route.request().url(),name=url.slice(prefix.length);
        if(!url.startsWith(prefix)||!names.includes(name))return route.abort();
        // A corrupted reviewed configuration must be rejected before inference.
        if(corrupt&&name.endsWith('.json'))
          return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{}'});
        await route.fulfill({status:302,headers:{'access-control-allow-origin':'*',location:base+'/test-models/'+name}});
      });
      const page=await context.newPage();
      await page.goto(base+'/voice-test');
      const result=await page.evaluate(async()=>{
        const {startKokoro}=await import('/studio/voice-kokoro.js');
        const {voiceAttribution}=await import('/studio/voice-plan.js');
        const worker=startKokoro();
        try{
          const r=await worker.predict({voiceId:'piper-faber-2026',spoken:'Este é um teste original da voz brasileira do Foreword.',speed:1,pauseMs:120},new AbortController().signal);
          let sum=0,peak=0,finite=true;
          for(const s of r.pcm){sum+=s*s;peak=Math.max(peak,Math.abs(s));finite&&=Number.isFinite(s);}
          return {voice:r.voiceId,rate:r.rate,samples:r.pcm.length,seconds:r.pcm.length/r.rate,rms:Math.sqrt(sum/r.pcm.length),peak,finite,credits:voiceAttribution([r.voiceId])};
        }catch(error){return {error:error.message};}
        finally{worker.close();}
      });
      if(corrupt){assert.match(result.error,/Integridade/);continue;}
      assert.equal(result.voice,'piper-faber-2026');
      assert.equal(result.rate,22050);
      assert.ok(result.finite&&result.seconds>0.5&&result.seconds<15&&result.rms>.001&&result.peak>0.01);
      assert.match(result.credits,/Cori Samuel/);
      assert.match(result.credits,/CC BY 4.0/);
      console.log('PASS: original audio, reviewed checkpoint, correct attribution, invalid config refused.',JSON.stringify(result));
    }finally{await context.close();}
  }
}finally{await browser?.close();await server.close();}

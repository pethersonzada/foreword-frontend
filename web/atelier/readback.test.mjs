import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadback} from './readback.js';

test('PBO: oito slots limitados, reuso entre lotes, inversão e descarte após erro',async()=>{
  const originalDocument=globalThis.document,originalReader=globalThis.FileReader;
  let frame=0,allocated=0,deleted=0,fences=0,deletedFences=0,flushes=0,waitFail=false,pollsLeft=0,bound=null,output;
  const gl={PIXEL_PACK_BUFFER:1,STREAM_READ:2,RGBA:3,UNSIGNED_BYTE:4,SYNC_GPU_COMMANDS_COMPLETE:5,
    ALREADY_SIGNALED:6,CONDITION_SATISFIED:7,WAIT_FAILED:8,TIMEOUT_EXPIRED:9,
    createBuffer:()=>({}),deleteBuffer:()=>deleted++,bindBuffer:(_,b)=>{bound=b;},
    bufferData:()=>allocated++,readPixels:()=>{bound.pixels=Uint8Array.from([++frame,0,0,255,frame+100,0,0,255]);},
    fenceSync:()=>{fences++;return {};},deleteSync:()=>deletedFences++,flush:()=>flushes++,
    clientWaitSync:()=>waitFail?8:pollsLeft-->0?9:6,isContextLost:()=>false,getBufferSubData:(_,offset,dst)=>dst.set(bound.pixels)};
  globalThis.document={createElement:()=>({getContext:()=>({
    createImageData:()=>({data:new Uint8Array(8)}),putImageData:image=>{output=image.data.slice();}
  }),toBlob(callback,type){const data=output.slice();queueMicrotask(()=>callback({type,data}));}})};
  globalThis.FileReader=class{readAsDataURL(blob){this.result=Array.from(blob.data);queueMicrotask(()=>this.onload());}};
  const reader=createReadback(gl,1,2);
  try{
    for(let batch=0;batch<3;batch++){
      const slots=Array.from({length:8},()=>reader.issue());
      assert.throws(()=>reader.issue(),/Fila/);
      reader.flush();
      const items=[];
      for(const slot of slots)items.push((await reader.snapshot(slot,'image/jpeg',.92)).encoded);
      const results=await Promise.all(items);
      for(let i=0;i<8;i++)assert.deepEqual(results[i].value.image,[101+batch*8+i,0,0,255,1+batch*8+i,0,0,255]);
    }
    assert.equal(allocated,8);
    assert.equal(deleted,0);
    assert.equal(flushes,3);
    assert.equal(deletedFences,fences);
    pollsLeft=3;
    const delayed=await reader.collect(reader.issue(),'image/jpeg',.92);
    assert.equal(delayed.fencePolls,4);
    assert.equal(allocated,8);
    waitFail=true;
    await assert.rejects(reader.collect(reader.issue(),'image/jpeg',.92),/sincronização/);
    assert.equal(deleted,1);
    const pending=reader.issue();
    reader.dispose();reader.dispose();
    await assert.rejects(reader.collect(pending,'image/jpeg',.92),/pendente/);
    assert.equal(deleted,allocated);
    assert.equal(deletedFences,fences);
  }finally{reader.dispose();globalThis.document=originalDocument;globalThis.FileReader=originalReader;}
});

// Bound outstanding GPU reads and retain allocated storage across batches.
// A failed or cancelled read is never returned to the free pool.
export function createReadback(gl,width,height){
  const size=width*height*4, capacity=8;
  if(typeof gl.fenceSync!=='function'||typeof gl.getBufferSubData!=='function')throw Error('WebGL2 indisponível');
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const pixels=new Uint8Array(size), image=ctx.createImageData(width,height);
  const active=new Set(), free=[];
  let disposed=false, dirty=false, collecting=false;
  function release(slot,reuse){
    if(!active.delete(slot))return;
    gl.deleteSync(slot.fence);
    if(reuse&&!disposed)free.push(slot.buffer);
    else gl.deleteBuffer(slot.buffer);
  }
  function issue(){
    if(disposed||active.size>=capacity)throw Error('Fila de captura indisponível');
    const cached=free.pop(), buffer=cached??gl.createBuffer();
    if(!buffer)throw Error('Buffer de captura indisponível');
    let fence;
    try{
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);
      if(!cached)gl.bufferData(gl.PIXEL_PACK_BUFFER,size,gl.STREAM_READ);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,0);
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence)throw Error('Sincronização de captura indisponível');
      const slot={buffer,fence};active.add(slot);dirty=true;return slot;
    }catch(e){if(fence)gl.deleteSync(fence);gl.deleteBuffer(buffer);throw e;}
    finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);}
  }
  function flush(){
    // Submit the whole batch once, not an extra round-trip per collected frame.
    if(dirty){gl.flush();dirty=false;}
  }
  async function snapshot(slot,type,quality){
    if(!active.has(slot)||disposed)throw Error('Captura não está pendente');
    if(collecting)throw Error('Coleta concorrente indisponível');
    collecting=true;
    let reusable=false;
    try{
      const waiting=performance.now();let polls=0;
      flush();
      for(;;){
        if(disposed||!active.has(slot)||gl.isContextLost())throw Error('Falha de sincronização da captura');
        const status=gl.clientWaitSync(slot.fence,0,0);polls++;
        if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)break;
        if(status===gl.WAIT_FAILED||performance.now()-waiting>30000)throw Error('Falha de sincronização da captura');
        // SwiftShader shares CPU with the encoder. Short initial polls catch
        // ready batches; back off on a longer fence instead of competing with
        // the rasterizer. The 30 s failure deadline remains unchanged.
        await new Promise(resolve=>setTimeout(resolve,polls<=2?0:polls<=8?4:8));
      }
      const ready=performance.now();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,slot.buffer);
      try{gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,pixels);}
      finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);}
      reusable=true;
      const row=width*4;
      for(let y=0;y<height;y++)image.data.set(pixels.subarray(y*row,(y+1)*row),(height-y-1)*row);
      ctx.putImageData(image,0,0);
      const copied=performance.now();
      let snapshotMs=0;
      // toBlob snapshots synchronously; encoding and FileReader may overlap
      // the next GPU wait. Resolve failures as values until the batch joins.
      const encoded=new Promise((resolve,reject)=>{canvas.toBlob(blob=>{
        if(!blob||blob.type!==type)return reject(Error('Captura indisponível'));
        const callback=performance.now(), reader=new FileReader();
        reader.onerror=()=>reject(Error('Falha ao ler captura'));
        reader.onload=()=>resolve({image:reader.result,fenceWaitMs:ready-waiting,fencePolls:polls,pixelCopyMs:copied-ready,snapshotMs,blobCallbackMs:Math.max(0,callback-copied-snapshotMs),serializeMs:performance.now()-callback});
        reader.readAsDataURL(blob);
      },type,quality);snapshotMs=performance.now()-copied;}).then(value=>({value}),error=>({error}));
      return {encoded};
    }finally{collecting=false;release(slot,reusable);}
  }
  async function collect(slot,type,quality){
    const {encoded}=await snapshot(slot,type,quality), result=await encoded;
    if(result.error)throw result.error;
    return result.value;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const slot of active)release(slot,false);
    for(const buffer of free)gl.deleteBuffer(buffer);
    free.length=0;
  }
  return {issue,flush,snapshot,collect,dispose};
}

// WebGL2 readback: queue GPU work in bounded pixel-pack buffers
// rather than synchronously extracting the default framebuffer for each toBlob.
// The caller owns the renderer and must not draw between render() and issue().
export function createReadback(gl,width,height){
  const size=width*height*4;
  if(typeof gl.fenceSync!=='function'||typeof gl.getBufferSubData!=='function')throw Error('WebGL2 indisponível');
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const pixels=new Uint8Array(size), image=ctx.createImageData(width,height);
  const slots=new Set();
  function release(slot){
    gl.deleteSync(slot.fence);gl.deleteBuffer(slot.buffer);slots.delete(slot);
  }
  function issue(){
    const buffer=gl.createBuffer();
    if(!buffer)throw Error('Buffer de captura indisponível');
    let fence;
    try{
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER,size,gl.STREAM_READ);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,0);
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence)throw Error('Sincronização de captura indisponível');
      const slot={buffer,fence};slots.add(slot);return slot;
    }catch(e){if(fence)gl.deleteSync(fence);gl.deleteBuffer(buffer);throw e;}
    finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);}
  }
  async function collect(slot,type,quality){
    try{
      const waiting=performance.now();
      gl.flush();
      for(;;){
        const status=gl.clientWaitSync(slot.fence,0,0);
        if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)break;
        if(status===gl.WAIT_FAILED||gl.isContextLost()||performance.now()-waiting>30000)throw Error('Falha de sincronização da captura');
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      const ready=performance.now();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,slot.buffer);
      try{gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,pixels);}
      finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);}
      const row=width*4;
      for(let y=0;y<height;y++)image.data.set(pixels.subarray(y*row,(y+1)*row),(height-y-1)*row);
      ctx.putImageData(image,0,0);
      const copied=performance.now();
      let snapshotMs=0;
      return new Promise((resolve,reject)=>{canvas.toBlob(blob=>{
        if(!blob||blob.type!==type)return reject(Error('Captura indisponível'));
        const callback=performance.now();
        const reader=new FileReader();
        reader.onerror=()=>reject(Error('Falha ao ler captura'));
        reader.onload=()=>resolve({image:reader.result,fenceWaitMs:ready-waiting,pixelCopyMs:copied-ready,snapshotMs,blobCallbackMs:Math.max(0,callback-copied-snapshotMs),serializeMs:performance.now()-callback});
        reader.readAsDataURL(blob);
      },type,quality);snapshotMs=performance.now()-copied;});
    }finally{release(slot);}
  }
  return {issue,collect,dispose:()=>{for(const slot of slots)release(slot);}};
}

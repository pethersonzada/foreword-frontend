// One bounded prefetch slot: capture runs in order and never overlaps another
// capture (the canvas is shared), but can overlap the consumer's encoder writes.
export async function* orderedCaptureBatches(frames,size,capture){
  if(!Number.isInteger(size)||size<1||size>8)throw Error('Lote inválido');
  const start=offset=>offset<frames.length?
    Promise.resolve().then(()=>capture(frames.slice(offset,offset+size)))
      .then(value=>({value}),error=>({error,failed:true})):null;
  let pending=start(0);
  try{
    for(let offset=0;pending;offset+=size){
      const waited=performance.now();
      const result=await pending;
      if(result.failed)throw result.error;
      const waitMs=performance.now()-waited;
      pending=start(offset+size);
      yield {...result.value,waitMs};
    }
  }finally{
    // Capture failures must not become unhandled rejections if the encoder fails.
    await pending;
  }
}

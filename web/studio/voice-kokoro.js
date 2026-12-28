export function encodeWave(samples, rate) {
  const buffer=new ArrayBuffer(44+samples.length*2);
  const view=new DataView(buffer);
  for(const [offset,label] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])
    for(let i=0;i<label.length;i++)view.setUint8(offset+i,label.charCodeAt(i));
  view.setUint32(4,buffer.byteLength-8,true);
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,rate,true);
  view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  view.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)
    view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
  return buffer;
}

export function startKokoro() {
  const worker=new Worker(new URL('./voice-kokoro-worker.js',import.meta.url),{type:'module'});
  let nextRequestId=0;
  let pending=false;
  let cancelPending;
  let closed=false;
  return {
    predict(line,signal){
      if(closed)throw Error('Worker Kokoro encerrado.');
      signal.throwIfAborted();
      if(pending)throw Error('Síntese Kokoro já está em andamento.');
      pending=true;
      const requestId=++nextRequestId;
      return new Promise((resolve,reject)=>{
        const cleanup=()=>{
          pending=false;
          cancelPending=undefined;
          clearTimeout(timer);
          signal.removeEventListener('abort',abort);
          worker.onmessage=null;
          worker.onerror=null;
        };
        const abort=()=>{cleanup();reject(signal.reason);};
        cancelPending=()=>{cleanup();reject(Error('Worker Kokoro encerrado.'));};
        const timer=setTimeout(()=>{cleanup();reject(Error('Tempo de síntese Kokoro excedido.'));},165_000);
        signal.addEventListener('abort',abort,{once:true});
        worker.onmessage=({data})=>{
          if(data.requestId!==requestId)return;
          cleanup();
          if(data.error)reject(Error(data.error));
          else resolve(data);
        };
        worker.onerror=event=>{cleanup();reject(Error(event.message||'Falha no worker de voz.'));};
        if(signal.aborted){abort();return;}
        try{worker.postMessage({requestId,line});}catch(error){cleanup();reject(error);}
      });
    },
    close:()=>{
      if(closed)return;
      closed=true;
      cancelPending?.();
      worker.terminate();
    },
  };
}

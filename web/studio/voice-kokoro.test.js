import test from 'node:test';
import assert from 'node:assert/strict';
import {startKokoro} from './voice-kokoro.js';

function withWorker(fn){
 const previous=globalThis.Worker;
 const workers=[];
 globalThis.Worker=class {
  constructor(){this.messages=[];this.terminated=false;workers.push(this);}
  postMessage(message){this.messages.push(message);}
  terminate(){this.terminated=true;}
 };
 return Promise.resolve().then(()=>fn(workers)).finally(()=>{globalThis.Worker=previous;});
}

test('Kokoro ignores late replies after abort and matches the current request',()=>withWorker(async workers=>{
 const session=startKokoro();const worker=workers[0];
 const first=new AbortController();const promise=session.predict({spoken:'primeiro'},first.signal);
 first.abort(Error('cancelado'));
 await assert.rejects(promise,/cancelado/);
 const second=session.predict({spoken:'segundo'},new AbortController().signal);
 assert.notEqual(worker.messages[0].requestId,worker.messages[1].requestId);
 worker.onmessage({data:{requestId:worker.messages[0].requestId,pcm:new Float32Array([1])}});
 worker.onmessage({data:{requestId:worker.messages[1].requestId,pcm:new Float32Array([2])}});
 assert.deepEqual([...((await second).pcm)],[2]);
 session.close();assert.equal(worker.terminated,true);
}));

test('Kokoro close rejects pending work and blocks new work',()=>withWorker(async workers=>{
 const session=startKokoro();const pending=session.predict({spoken:'teste'},new AbortController().signal);
 assert.throws(()=>session.predict({spoken:'duplicado'},new AbortController().signal),/andamento/);
 session.close();
 await assert.rejects(pending,/encerrado/);
 assert.throws(()=>session.predict({spoken:'depois'},new AbortController().signal),/encerrado/);
 assert.equal(workers[0].terminated,true);
}));

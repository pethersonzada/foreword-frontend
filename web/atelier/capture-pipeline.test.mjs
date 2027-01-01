import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orderedCaptureBatches} from './capture-pipeline.mjs';
test('prefetch stays bounded, ordered and overlaps the consumer',async()=>{
  const calls=[],out=[];
  let active=0,max=0;
  const capture=async group=>{calls.push(group);max=Math.max(max,++active);await Promise.resolve();active--;return {group};};
  for await(const {group} of orderedCaptureBatches([0,1,2,3,4,5,6,7,8],4,capture)){
    out.push(...group);
    await Promise.resolve();
    assert.ok(calls.length<=Math.ceil(out.length/4)+1);
  }
  assert.deepEqual(out,[0,1,2,3,4,5,6,7,8]);assert.equal(max,1);
});
test('propagates capture failure and handles consumer abort with pending failure',async()=>{
  const capture=async group=>{if(group[0])throw Error('capture');return {group};};
  await assert.rejects(async()=>{for await(const item of orderedCaptureBatches([0,1],1,capture))void item;},/capture/);
  await assert.rejects(async()=>{for await(const item of orderedCaptureBatches([0,1],1,capture))throw Error('encoder');},/encoder/);
});

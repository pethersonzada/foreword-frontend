import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRenderDimensions} from './render-limits.js';
const gpu={maxTextureSize:4096,maxRenderbufferSize:2048,maxViewportDims:[1920,2048]};
test('accepts a portrait 1080p render within GPU limits',()=>assert.deepEqual(validateRenderDimensions(1080,1920,gpu),{width:1080,height:1920}));
test('rejects invalid dimensions before initializing WebGL',()=>{
 for(const dimensions of [[0,1080],[-1,720],[1080,NaN],[1.5,900],[Infinity,100]])
  assert.throws(()=>validateRenderDimensions(...dimensions),RangeError);
});
test('rejects exceeding each GPU constraint',()=>{
 for(const dimensions of [[2049,100],[100,2049],[1921,100],[4097,100]])
  assert.throws(()=>validateRenderDimensions(...dimensions,gpu),RangeError);
});
test('rejects missing GPU capabilities',()=>assert.throws(()=>validateRenderDimensions(1080,1920,{...gpu,maxViewportDims:null}),RangeError));

import * as T from 'three';
import {validateRenderDimensions} from './render-limits.js';
// Shared renderer policy for procedural and directed scenes.
export function createForewordRenderer(canvas,width,height,{economical=false,exposure=1.22}={}) {
  validateRenderDimensions(width,height);
  if (!Number.isFinite(exposure)||exposure<=0||exposure>8) throw new RangeError('Exposição cinematográfica inválida.');
  const renderer=new T.WebGLRenderer({canvas,antialias:!economical,alpha:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});
  try {
    const gl=renderer.getContext();
    const viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    validateRenderDimensions(width,height,{maxTextureSize:renderer.capabilities.maxTextureSize,maxRenderbufferSize:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),maxViewportDims:viewport});
    renderer.setPixelRatio(1);
    renderer.setSize(width,height,false);
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=exposure;
    return renderer;
  } catch(error) { renderer.dispose(); renderer.forceContextLoss(); throw error; }
}

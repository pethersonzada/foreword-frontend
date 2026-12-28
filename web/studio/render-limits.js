// Pure GPU budget validation, shared by WebGL initialization and unit tests.
export function validateRenderDimensions(width,height,limits){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0)
    throw new RangeError('Dimensões de renderização inválidas.');
  if(limits){
    const {maxTextureSize,maxRenderbufferSize,maxViewportDims}=limits;
    if(![maxTextureSize,maxRenderbufferSize,maxViewportDims?.[0],maxViewportDims?.[1]].every(n=>Number.isFinite(n)&&n>0))
      throw new RangeError('Limites gráficos inválidos.');
    if(width>maxTextureSize||height>maxTextureSize||width>maxRenderbufferSize||height>maxRenderbufferSize||width>maxViewportDims[0]||height>maxViewportDims[1])
      throw new RangeError('Resolução excede a capacidade gráfica do dispositivo.');
  }
  return {width,height};
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../dist/resample-worker.js', import.meta.url), 'utf8');
function sample(pixels, sw, sh, width, height, overrides = {}) {
  let result;
  const self = { postMessage: value => { result = value; } };
  vm.runInNewContext(source, { self, Math, Uint8Array, Uint8ClampedArray, Float32Array, Array, Map, Set });
  self.onmessage({ data: { pixels: new Uint8ClampedArray(pixels).buffer, sourceWidth: sw, sourceHeight: sh,
    width, height, crop: {x:0,y:0,width:sw,height:sh}, destination:{x:0,y:0,width,height}, ...overrides } });
  assert.equal(result.error, undefined);
  return new Uint8ClampedArray(result.pixels);
}
test('integer 1:1 opaque pixels remain exactly unchanged', () => {
  const pixels = Array.from({length:7*5}, (_,i)=>[(i*37)%256,(i*19)%256,(i*71)%256,255]).flat();
  assert.deepEqual([...sample(pixels,7,5,7,5)],pixels);
});
test('constant sRGB gray stays gray through a noninteger reduction', () => {
  const pixels = Array.from({length:17*13}, ()=>[128,128,128,255]).flat();
  const result = sample(pixels,17,13,9,7);
  assert.ok([...result].every((v,i)=>v===(i%4===3?255:128)));
});
test('symmetric integer padding does not move the image or leak into margins', () => {
  const pixels = Array.from({length:6*4},()=>[0,0,0,255]).flat();
  const result = sample(pixels,6,4,10,8,{destination:{x:2,y:2,width:6,height:4}});
  for(let y=0;y<8;y++) for(let x=0;x<10;x++) {
    const expected=x>=2&&x<8&&y>=2&&y<6?0:255;
    assert.equal(result[(y*10+x)*4],expected);
  }
});
test('downsampling averages light rather than darkening a black/white pattern', () => {
  const pixels=Array.from({length:64*64},(_,i)=>{const v=((i%64+Math.floor(i/64))%2)*255;return[v,v,v,255]}).flat();
  const result=sample(pixels,64,64,8,8);
  assert.ok(result[(3*8+3)*4]>=186&&result[(3*8+3)*4]<=189);
});
test('transparent pixels composite onto white without colored fringes', () => {
  assert.deepEqual([...sample([255,0,0,0],1,1,1,1)],[255,255,255,255]);
});
test('fractional padding is centered and symmetric', () => {
  const pixels=Array.from({length:10*6},()=>[0,0,0,255]).flat();
  const result=sample(pixels,10,6,10,6,{destination:{x:.75,y:.45,width:8.5,height:5.1}});
  for(let y=0;y<6;y++) for(let x=0;x<10;x++) {
    assert.equal(result[(y*10+x)*4],result[(y*10+9-x)*4]);
    assert.equal(result[(y*10+x)*4],result[((5-y)*10+x)*4]);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createCaptureCamera,captureTransform,screenToCapture,captureToScreen,zoomCaptureCamera,panCaptureCamera,followCaptureCamera,resetCaptureCamera} from '../src/game/capture-camera.js';

test('captured image fits without stretching and starts with a free camera',()=>{
  const c=createCaptureCamera(2311,1246),t=captureTransform(c,600,450);
  assert.equal(c.follow,false);assert.equal(c.zoom,1);
  assert.equal(t.scale,600/2311);
  assert(Math.abs(t.offsetX)<1e-9);assert(t.offsetY>0);
});
test('image picking stays aligned after panning and zooming',()=>{
  const c=createCaptureCamera(2311,1246);
  panCaptureCamera(c,130,-90);zoomCaptureCamera(c,2);
  const p={x:1100,y:850},s=captureToScreen(c,600,450,p);
  const back=screenToCapture(c,600,450,s);
  assert(Math.abs(back.x-p.x)<1e-9);assert(Math.abs(back.y-p.y)<1e-9);
});
test('following recenters independently and panning unlocks it',()=>{
  const a=createCaptureCamera(2311,1246),b=createCaptureCamera(2311,1246);
  followCaptureCamera(a,true,{x:1000,y:800});assert.deepEqual(a.center,{x:1000,y:800});
  assert.equal(a.follow,true);assert.equal(b.follow,false);
  panCaptureCamera(a,10,0);assert.equal(a.follow,false);assert.equal(b.center.x,2311/2);
});
test('capture zoom is bounded',()=>{
  const c=createCaptureCamera(2311,1246);zoomCaptureCamera(c,100);assert.equal(c.zoom,5);
  zoomCaptureCamera(c,.0001);assert.equal(c.zoom,.75);
});
test('reset preserves the camera object used by the running renderer',()=>{
  const c=createCaptureCamera(2311,1246),rendererHandle=c;
  followCaptureCamera(c,true,{x:500,y:700});zoomCaptureCamera(c,2);
  resetCaptureCamera(c);
  assert.equal(c,rendererHandle);assert.equal(rendererHandle.follow,false);assert.equal(rendererHandle.zoom,1);
  assert.deepEqual(rendererHandle.center,{x:2311/2,y:1246/2});
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCameraState, panCamera, zoomCamera, setFollowing, updateCamera, recenterCamera } from '../src/game/camera.js';
import { cameraBounds } from '../src/game/camera.js';
test('each camera starts zoomed out and free', () => {
  const c=createCameraState({x:26,y:33});assert.equal(c.follow,false);assert.equal(c.span,46);
  assert.deepEqual(c.center,{x:26,y:33});
});
test('enabling follow immediately recenters, then tracks movement', () => {
  const c=createCameraState({x:20,y:20});
  setFollowing(c,true,{x:30,y:40});assert.deepEqual(c.center,{x:30,y:40});
  updateCamera(c,{x:32,y:41},1);assert.equal(c.center.x,32);assert.equal(c.center.y,41);
  setFollowing(c,false,{x:32,y:41}); updateCamera(c,{x:70,y:80},1);assert.equal(c.center.x,32);
});
test('panning unlocks follow and stays inside the map', () => {
  const c=createCameraState({x:20,y:20});setFollowing(c,true,{x:20,y:20});panCamera(c,200,-200);
  assert.equal(c.follow,false);assert.deepEqual(c.center,{x:99,y:1});
});
test('zoom is bounded and cameras do not share state', () => {
  const a=createCameraState({x:20,y:20}),b=createCameraState({x:40,y:40});
  zoomCamera(a,.001);assert.equal(a.span,16);assert.equal(b.span,46);
  zoomCamera(a,1000);assert.equal(a.span,100);
  recenterCamera(a,{x:50,y:50});assert.deepEqual(a.center,{x:50,y:50});
});
test('portrait and landscape overview bounds match the game camera', () => {
  const c=createCameraState({x:26,y:33});
  assert.deepEqual(cameraBounds(c,.8),{width:36.800000000000004,height:46});
  assert.deepEqual(cameraBounds(c,2),{width:46,height:23});
});

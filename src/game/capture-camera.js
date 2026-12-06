const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
export function createCaptureCamera(width,height) {
  return {width,height,center:{x:width/2,y:height/2},zoom:1,follow:false};
}
export function captureTransform(camera,width,height) {
  const scale=Math.min(width/camera.width,height/camera.height)*camera.zoom;
  return {scale,offsetX:width/2-camera.center.x*scale,offsetY:height/2-camera.center.y*scale};
}
export function screenToCapture(camera,width,height,p) {
  const t=captureTransform(camera,width,height);
  return {x:(p.x-t.offsetX)/t.scale,y:(p.y-t.offsetY)/t.scale};
}
export function captureToScreen(camera,width,height,p) {
  const t=captureTransform(camera,width,height);
  return {x:p.x*t.scale+t.offsetX,y:p.y*t.scale+t.offsetY};
}
export function zoomCaptureCamera(camera,factor) {camera.zoom=clamp(camera.zoom*factor,.75,5);}
export function panCaptureCamera(camera,dx,dy) {
  camera.follow=false;
  camera.center.x=clamp(camera.center.x+dx,0,camera.width);
  camera.center.y=clamp(camera.center.y+dy,0,camera.height);
}
export function followCaptureCamera(camera,enabled,champion) {
  camera.follow=enabled;
  if(enabled){camera.center.x=champion.x;camera.center.y=champion.y;}
}
export function resetCaptureCamera(camera) {
  camera.center={x:camera.width/2,y:camera.height/2};camera.zoom=1;camera.follow=false;
}

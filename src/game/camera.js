const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createCameraState(champion) {
  return { center: {x:champion.x,y:champion.y}, span:46, follow:false };
}
export function recenterCamera(camera, champion) {
  camera.center.x=champion.x; camera.center.y=champion.y;
}
export function setFollowing(camera, enabled, champion) {
  camera.follow=enabled;
  if(enabled) recenterCamera(camera,champion);
}
export function updateCamera(camera, champion) {
  if(camera.follow) recenterCamera(camera,champion);
}
export function panCamera(camera, dx, dy) {
  camera.follow=false;
  camera.center.x=clamp(camera.center.x+dx,1,99);
  camera.center.y=clamp(camera.center.y+dy,1,99);
}
export function zoomCamera(camera, factor) {
  camera.span=clamp(camera.span*factor,16,100);
}
export function cameraBounds(camera,aspect) {
  const height=camera.span/Math.max(aspect,1);
  return {width:height*aspect,height};
}

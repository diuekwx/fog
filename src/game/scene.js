import * as THREE from 'three';
import { WALLS, BRUSH, inPoly, inWall, champOf, seenBy, SIGHT, visibilityPolygon } from './model.js';
import { createCameraState, updateCamera, panCamera, zoomCamera, setFollowing, recenterCamera, cameraBounds } from './camera.js';
import minimapImage from '../data/minimap.js';

const COLORS={blue:0x58b5ec,red:0xf17d69,ward:0xf3ce78,control:0xee8eb7,farsight:0x85e3dc};
function random(seed=72) {
  return ()=>{seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
}
function shapeOf(points) {
  const s=new THREE.Shape();points.forEach(([x,y],i)=>i?s.lineTo(x,-y):s.moveTo(x,-y));s.closePath();return s;
}
function area(p) {return Math.abs(p.reduce((n,[x,y],i)=>{const b=p[(i+1)%p.length];return n+x*b[1]-b[0]*y;},0)/2);}
function mesh(geometry,material,parent,x=0,y=0,z=0) {
  const object=new THREE.Mesh(geometry,material);object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;parent.add(object);return object;
}
function groundTexture() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d'),rand=random(122),data=ctx.createImageData(1024,1024);
  // Terrain color is reconstructed from the minimap silhouette, not stretched map art.
  for(let y=0;y<1024;y++)for(let x=0;x<1024;x++) {
    const wx=x/1024*100,wy=y/1024*100,wall=inWall(wx,wy),lane=Math.abs(wx+wy-100)<4.1||wx<11||wy>89||wy<10||wx>89;
    const noise=(rand()-.5)*12;
    const c=wall?[39,58,43]:lane?[112,112,81]:[89,109,66];
    const i=(y*1024+x)*4;for(let j=0;j<3;j++)data.data[i+j]=c[j]+noise;data.data[i+3]=255;
  }
  ctx.putImageData(data,0,0);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  // The source image identifies the winding river and base floors precisely.
  const image=new Image();
  image.onload=()=>{
    const sample=document.createElement('canvas');sample.width=sample.height=512;
    const sc=sample.getContext('2d');sc.drawImage(image,0,0);const pixels=sc.getImageData(0,0,512,512).data;
    for(let y=0;y<1024;y++)for(let x=0;x<1024;x++) {
      const p=(Math.floor(y/2)*512+Math.floor(x/2))*4,[r,g,b]=pixels.subarray(p,p+3),i=(y*1024+x)*4;
      if(b>100&&g>100&&r<70) {
        const ripple=Math.sin((x+y)*.1)*3+rand()*5;data.data[i]=37+ripple;data.data[i+1]=95+ripple;data.data[i+2]=94+ripple;
      } else if(b>80&&r>65&&g>100&&Math.abs(g-b)<35) {
        const stone=((x+y)%41<2||(x-y+2048)%57<2)?-13:0;
        data.data[i]=107+stone;data.data[i+1]=119+stone;data.data[i+2]=109+stone;
      }
    }
    ctx.putImageData(data,0,0);
    // Small cracks, grass tufts, and flat paving stones give close camera views detail.
    for(let i=0;i<7200;i++) {
      const x=rand()*1024,y=rand()*1024;if(inWall(x/10.24,y/10.24))continue;
      ctx.strokeStyle=rand()<.5?'rgba(31,48,28,.16)':'rgba(169,174,120,.16)';ctx.lineWidth=.7;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*5-2,y-rand()*5);ctx.stroke();
    }
    texture.needsUpdate=true;
  };
  image.src=minimapImage;
  return {texture,dispose:()=>{image.onload=null;texture.dispose();}};
}

/** Owns one team's scene and its independent camera. No simulation mutations. */
export function createScene(host,game,team) {
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.28;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label',`${team==='blue'?'Blue':'Red'} team's angled game view`);
  host.appendChild(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#192a27');
  const camera=new THREE.OrthographicCamera(-23,23,23,-23,.1,260);
  const cameraState=createCameraState(champOf(game,team));
  const fogCanvas=document.createElement('canvas');fogCanvas.width=fogCanvas.height=512;
  const fogCtx=fogCanvas.getContext('2d');fogCtx.fillStyle='#fff';fogCtx.fillRect(0,0,512,512);
  const visionTexture=new THREE.CanvasTexture(fogCanvas);
  visionTexture.minFilter=THREE.LinearFilter;visionTexture.magFilter=THREE.LinearFilter;
  const materials=[],geometries=new Set();let disposed=false,lastRevision=-1,aspect=1;
  const uniforms={vision:{value:visionTexture},time:{value:0}};
  const material=(color,options={})=>{
    const m=new THREE.MeshStandardMaterial({color,roughness:.93,metalness:0,...options});
    m.onBeforeCompile=shader=>{
      shader.uniforms.uVision=uniforms.vision;
      shader.vertexShader='varying vec2 vMapPosition;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        vec4 fogWorld = vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          fogWorld = instanceMatrix * fogWorld;
        #endif
        vMapPosition = (modelMatrix * fogWorld).xz;`);
      shader.fragmentShader='uniform sampler2D uVision; varying vec2 vMapPosition;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <dithering_fragment>',`#include <dithering_fragment>
        float visibleGround = texture2D(uVision, vec2(vMapPosition.x / 100.0, 1.0 - vMapPosition.y / 100.0)).r;
        gl_FragColor.rgb *= mix(0.24, 1.0, visibleGround);`);
    };
    m.customProgramCacheKey=()=> 'team-vision-v1';materials.push(m);return m;
  };
  scene.add(new THREE.HemisphereLight(0xc4e0c6,0x273b37,2.1));
  const sun=new THREE.DirectionalLight(0xffe2ad,3.1);sun.position.set(-25,70,20);sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);sun.shadow.camera.left=-65;sun.shadow.camera.right=65;sun.shadow.camera.top=65;sun.shadow.camera.bottom=-65;
  sun.shadow.camera.far=200;sun.shadow.normalBias=.06;sun.target.position.set(50,0,50);scene.add(sun,sun.target);
  const ground=groundTexture();
  const floor=mesh(new THREE.PlaneGeometry(100,100),material(0xffffff,{map:ground.texture}),scene,50,-.02,50);
  floor.rotation.x=-Math.PI/2;
  const stone=material(0x6c7968),stoneSide=material(0x47554d),moss=material(0x657a47);
  const rockPolys=WALLS.filter(p=>area(p)<400);
  const rand=random(32);
  for(const p of rockPolys) {
    const height=1.25+rand()*.5;
    const geometry=new THREE.ExtrudeGeometry(shapeOf(p),{depth:height,bevelEnabled:true,bevelSize:.18,bevelThickness:.18,bevelSegments:1,steps:1});
    const cliff=mesh(geometry,[stone,stoneSide],scene);cliff.rotation.x=-Math.PI/2;
    const cap=new THREE.ShapeGeometry(shapeOf(p));const patch=mesh(cap,moss,scene,0,height+.2,0);patch.rotation.x=-Math.PI/2;
    // Faceted boulders break the silhouette into natural rock strata.
    for(let i=0;i<p.length;i+=3) {
      const [x,y]=p[i],rock=mesh(new THREE.DodecahedronGeometry(.42+rand()*.33,0),stone,scene,x,height*.65,y);
      rock.scale.set(1.3,.85,1);rock.rotation.set(rand(),rand()*4,rand());
    }
  }
  const trunkMat=material(0x514c37),leafMat=material(0x335441),leafLight=material(0x466242);
  const treePositions=[];
  for(let i=0;i<3200&&treePositions.length<850;i++) {
    const x=4+rand()*92,y=4+rand()*92;
    if(inWall(x,y)&&inWall(x-.8,y)&&inWall(x+.8,y)&&inWall(x,y-.8)&&inWall(x,y+.8))treePositions.push([x,y,.7+rand()*.6]);
  }
  const dummy=new THREE.Object3D();
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.13,.2,1.6,5),trunkMat,treePositions.length);
  const leaves=new THREE.InstancedMesh(new THREE.ConeGeometry(.95,2.4,7),leafMat,treePositions.length*2);
  const crowns=new THREE.InstancedMesh(new THREE.ConeGeometry(.72,1.9,7),leafLight,treePositions.length);
  for(let i=0;i<treePositions.length;i++) {
    const [x,z,s]=treePositions[i];dummy.position.set(x,1.8,z);dummy.scale.set(s,s,s);dummy.rotation.y=rand()*6;dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
    dummy.position.y=2.5+s;dummy.updateMatrix();leaves.setMatrixAt(i*2,dummy.matrix);
    dummy.position.y+=s*.85;dummy.scale.setScalar(s*.85);dummy.updateMatrix();leaves.setMatrixAt(i*2+1,dummy.matrix);
    dummy.position.y+=s*.8;dummy.scale.setScalar(s*.8);dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix);
  }
  for(const object of [trunks,leaves,crowns]){object.castShadow=true;object.receiveShadow=true;scene.add(object);}
  const grassGeometry=new THREE.BufferGeometry();
  grassGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-.06,0,0,.06,0,0,-.02,.55,.01,.05,.55,.01,.14,1.1,.04],3));
  grassGeometry.setIndex([0,1,2,1,3,2,2,3,4]);grassGeometry.computeVertexNormals();
  const grassMaterial=material(0x718c37,{side:THREE.DoubleSide});
  const blades=[];
  for(const p of BRUSH) {
    const xs=p.map(v=>v[0]),ys=p.map(v=>v[1]),x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
    for(let i=0;i<550;i++) {const x=x0+rand()*w,y=y0+rand()*h;if(inPoly(x,y,p))blades.push([x,y]);}
  }
  const grass=new THREE.InstancedMesh(grassGeometry,grassMaterial,blades.length),color=new THREE.Color();
  for(let i=0;i<blades.length;i++) {
    const [x,z]=blades[i];dummy.position.set(x,.02,z);dummy.scale.setScalar(.65+rand()*.7);dummy.rotation.set(0,rand()*6.28,0);dummy.updateMatrix();grass.setMatrixAt(i,dummy.matrix);
    color.setHSL(.21+rand()*.04,.35+rand()*.2,.24+rand()*.14);grass.setColorAt(i,color);
  }
  grass.castShadow=true;grass.receiveShadow=true;scene.add(grass);
  // Paving stones over the central lane, aligned with its world-space diagonal.
  const pavingMat=material(0x8b9075);
  for(let t=10;t<91;t+=1.9) {
    if(inWall(t,100-t))continue;
    const tile=mesh(new THREE.BoxGeometry(1.55,.035,1.15),pavingMat,scene,t,.005,100-t);
    tile.rotation.y=Math.PI/4+(rand()-.5)*.1;
  }
  const unitMeshes=new Map();
  const teamMaterials={blue:material(COLORS.blue,{roughness:.45,metalness:.25}),red:material(COLORS.red,{roughness:.45,metalness:.25})};
  const wardMaterials=Object.fromEntries(['ward','control','farsight'].map(kind=>[kind,material(COLORS[kind],{emissive:COLORS[kind],emissiveIntensity:.18,roughness:.35})]));
  const darkMetal=material(0x36424a,{metalness:.55,roughness:.5}),gold=material(0xd2b97b,{metalness:.35,roughness:.5});
  function createUnit(u) {
    const group=new THREE.Group(),paint=teamMaterials[u.team];
    if(u.kind==='champ') {
      const ring=mesh(new THREE.TorusGeometry(.63,.075,5,36),paint,group,0,.08,0);ring.rotation.x=Math.PI/2;
      mesh(new THREE.CylinderGeometry(.25,.34,.8,8),paint,group,0,.8,0);
      mesh(new THREE.SphereGeometry(.22,10,8),gold,group,0,1.42,0);
      const cape=mesh(new THREE.ConeGeometry(.43,.95,4),paint,group,0,.66,.18);cape.rotation.y=Math.PI/4;
      const weapon=mesh(new THREE.BoxGeometry(.09,1.1,.13),gold,group,.45,.75,-.12);weapon.rotation.z=-.3;
      mesh(new THREE.CylinderGeometry(.15,.15,.48,6),darkMetal,group,-.17,.25,0);
      mesh(new THREE.CylinderGeometry(.15,.15,.48,6),darkMetal,group,.17,.25,0);
      // Health bar reads at gameplay zoom without relying on a DOM label position.
      mesh(new THREE.BoxGeometry(1.15,.11,.13),darkMetal,group,0,1.95,0);
      mesh(new THREE.BoxGeometry(1.02,.07,.15),paint,group,0,1.97,.02);
    } else if(u.kind==='tower') {
      mesh(new THREE.CylinderGeometry(.7,.9,.4,8),stone,group,0,.2,0);
      mesh(new THREE.CylinderGeometry(.32,.55,1.6,7),stoneSide,group,0,1.1,0);
      mesh(new THREE.CylinderGeometry(.7,.4,.4,6),stone,group,0,2.05,0);
      const crystal=mesh(new THREE.OctahedronGeometry(.48),paint,group,0,2.65,0);crystal.scale.y=1.5;
    } else {
      const gem=wardMaterials[u.kind];
      mesh(new THREE.CylinderGeometry(.13,.23,.8,6),gold,group,0,.4,0);
      mesh(new THREE.OctahedronGeometry(.32),gem,group,0,.95,0);
      const ring=mesh(new THREE.TorusGeometry(.36,.045,5,20),paint,group,0,.08,0);ring.rotation.x=Math.PI/2;
    }
    scene.add(group);unitMeshes.set(u.id,group);return group;
  }
  const rangeMaterial=new THREE.LineDashedMaterial({color:COLORS[team],transparent:true,opacity:.55,dashSize:.2,gapSize:.15});
  const rangeGeometry=new THREE.BufferGeometry().setFromPoints(Array.from({length:97},(_,i)=>new THREE.Vector3(Math.cos(i/96*Math.PI*2)*SIGHT.champ,.06,Math.sin(i/96*Math.PI*2)*SIGHT.champ)));
  const rangeCircle=new THREE.Line(rangeGeometry,rangeMaterial);rangeCircle.computeLineDistances();scene.add(rangeCircle);
  const marker=mesh(new THREE.TorusGeometry(.42,.035,4,24),teamMaterials[team],scene);marker.rotation.x=Math.PI/2;marker.visible=false;
  const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const target=new THREE.Vector3();
  function resize() {
    const w=Math.max(host.clientWidth,1),h=Math.max(host.clientHeight,1);aspect=w/h;renderer.setSize(w,h,false);updateProjection();
  }
  function updateProjection() {
    const {height:vertical,width:horizontal}=cameraBounds(cameraState,aspect);
    camera.left=-horizontal/2;camera.right=horizontal/2;camera.top=vertical/2;camera.bottom=-vertical/2;camera.updateProjectionMatrix();
  }
  function updatePose() {
    const c=cameraState.center;camera.position.set(c.x,53,c.y+40);camera.lookAt(c.x,0,c.y);camera.updateMatrixWorld();
  }
  function pick(clientX,clientY) {
    const r=renderer.domElement.getBoundingClientRect();pointer.set((clientX-r.left)/r.width*2-1,-(clientY-r.top)/r.height*2+1);
    raycaster.setFromCamera(pointer,camera);const point=new THREE.Vector3();return raycaster.ray.intersectPlane(groundPlane,point)?{x:point.x,y:point.z}:null;
  }
  function updateFog() {
    fogCtx.setTransform(1,0,0,1,0,0);fogCtx.fillStyle='#000';fogCtx.fillRect(0,0,512,512);
    fogCtx.setTransform(5.12,0,0,5.12,0,0);fogCtx.fillStyle='#fff';
    for(const u of game.units) {
      if(u.team!==team)continue;const points=visibilityPolygon(u);
      fogCtx.beginPath();points.forEach(([x,y],i)=>i?fogCtx.lineTo(x,y):fogCtx.moveTo(x,y));fogCtx.closePath();fogCtx.fill();
    }
    visionTexture.needsUpdate=true;
  }
  function render(time) {
    if(disposed)return;
    uniforms.time.value=time;updateCamera(cameraState,champOf(game,team));updatePose();
    if(game.revision!==lastRevision) {
      lastRevision=game.revision;updateFog();
      for(const [id,object] of unitMeshes)if(!game.units.some(u=>u.id===id)){scene.remove(object);object.traverse(child=>child.geometry?.dispose());unitMeshes.delete(id);}
      for(const u of game.units) {
        const object=unitMeshes.get(u.id)||createUnit(u);object.position.set(u.x,0,u.y);
        object.visible=seenBy(game,team,u)||(game.ghosts&&u.kind!=='tower');
        const isGhost=game.ghosts&&!seenBy(game,team,u);
        object.scale.setScalar(isGhost?.6:1);
      }
    }
    const champion=champOf(game,team);rangeCircle.visible=game.ranges;rangeCircle.position.set(champion.x,0,champion.y);
    marker.visible=!!champion.target;if(champion.target)marker.position.set(champion.target[0],.07,champion.target[1]);
    renderer.render(scene,camera);
  }
  function disposeObject(object) {
    object.traverse(child=>{if(child.geometry)geometries.add(child.geometry);});
  }
  const observer=new ResizeObserver(resize);observer.observe(host);resize();updatePose();
  return {
    cameraState,canvas:renderer.domElement,pick,render,fogCanvas,
    zoom(factor){zoomCamera(cameraState,factor);updateProjection();},
    follow(enabled){setFollowing(cameraState,enabled,champOf(game,team));updatePose();},
    recenter(){recenterCamera(cameraState,champOf(game,team));updatePose();},
    pan(dx,dy){panCamera(cameraState,dx,dy);updatePose();},
    viewport(){return {span:cameraState.span,center:{...cameraState.center},aspect};},
    dispose(){
      if(disposed)return;disposed=true;observer.disconnect();ground.dispose();
      disposeObject(scene);for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
      rangeMaterial.dispose();visionTexture.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
    },
  };
}

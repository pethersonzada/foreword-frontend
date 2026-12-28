import {createForewordRenderer} from './render-engine.js';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sample, PROPS } from './blocking.js';
import { cinemaProfile, faceAt, EXTERIORS } from './cinema-director.js';
import { fitPortraitPair } from './cinema-camera.js';
import { buildCinemaStage } from './cinema-stage.js';
import { buildRelayStage, RELAY_LOOKS } from './cinema-relay.js';
import { createCinemaFinish } from './cinema-finish.js';
import { createCinemaActor } from './cinema-character.js';
import { ARM, aimLimb } from './cinema-skin.js';
import { actingBeat, strideAt, plantedFoot, groundLeg, poseWeights, lookToward } from './cinema-acting.js';

const box = new T.BoxGeometry();
const ball = new T.SphereGeometry(1, 14, 10);
const pipe = new T.CylinderGeometry(1, 1, 1, 14);
const hoop = new T.TorusGeometry(1, .09, 7, 28);
const poly = new T.IcosahedronGeometry(1);
for (const geometry of [box, ball, pipe, hoop, poly]) geometry.userData.shared = true;

const paint = (color, extra) => new T.MeshStandardMaterial({ color, roughness: .72, ...extra });
const glow = color => new T.MeshBasicMaterial({ color });
const pi = Math.PI;

function mesh(group, geometry, material, x, y, z, sx, sy = sx, sz = sx) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.scale.set(sx, sy, sz);
  group.add(object);
  return object;
}

function group(parent, x = 0, y = 0, z = 0) {
  const child = new T.Group();
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

// Merge only static scenery. Animated props and articulated limbs stay independent.
function batchStatic(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), byMaterial = new Map();
  root.traverse(object=>{
    if(!object.isMesh || Array.isArray(object.material) || object.material.transparent) return;
    const groups=byMaterial.get(object.material)??[[],[]];
    groups[object.geometry.index?0:1].push(object);
    byMaterial.set(object.material,groups);
  });
  const batches=[...byMaterial].flatMap(([material,groups])=>groups.map(list=>[material,list]));
  for(const [material,list] of batches){
    if(list.length<2)continue;
    const parts=list.map(o=>o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld)));
    const merged=mergeGeometries(parts);
    parts.forEach(g=>g.dispose());
    if(!merged)continue;
    for(const o of list)o.removeFromParent();
    const batch=new T.Mesh(merged,material);
    batch.matrixAutoUpdate=false;batch.updateMatrix();root.add(batch);
  }
  root.matrixAutoUpdate=false;root.updateMatrix();
}
function contactTexture() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(32,32,2,32,32,32);
  g.addColorStop(0,'rgba(8,10,19,.76)');g.addColorStop(.45,'rgba(8,10,19,.42)');g.addColorStop(1,'rgba(8,10,19,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  return new T.CanvasTexture(canvas);
}
function contactShadow(scene,map,width=1.25,depth=.86) {
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const mesh=new T.Mesh(new T.PlaneGeometry(width,depth),material);
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.045;scene.add(mesh);
  return mesh;
}
function architecture(parent, type, palette) {
  if(buildRelayStage(parent,type)||buildCinemaStage(parent,type))return;
  const { steel, stone, dark, floor, orange, cyan } = palette;
  mesh(parent, box, floor, 0, -.19, -8, 42, .33, 47);
  for (let n = 0; n < 11; n++)
    mesh(parent, box, stone, 0, -.013, 2 - n * 1.32, 2.6, .041, 1);

  if (type === 'room' || type === 'hall') {
    const wall = paint(0x3a3548), trim = paint(0x202632), wood = paint(0x765348);
    mesh(parent, box, wall, -3.4, 2.1, -2.2, .22, 4.2, 8.2);
    mesh(parent, box, wall, 3.4, 2.1, -2.2, .22, 4.2, 8.2);
    mesh(parent, box, wall, 0, 3.35, -5.5, 6.8, 1.7, .22);
    for (let i=0;i<9;i++) mesh(parent, box, wood, 0, .012, 1.6-i*.85, 6.7,.05,.82);
    for (const side of [-1,1]) {
      mesh(parent,box,trim,side*3.25,.13,-2.2,.13,.24,8.1);
      for(let i=0;i<3;i++) {
        mesh(parent,box,steel,side*3.24,2.9,-.7-i*2.1,.09,.5,.72);
        mesh(parent,box,orange,side*3.17,2.9,-.7-i*2.1,.04,.14,.48);
      }
    }
    if(type==='room'){
      mesh(parent,box,trim,-1.85,1.9,-5.36,2.55,2.4,.13);
      mesh(parent,box,cyan,-1.85,1.9,-5.28,2.27,2.1,.06);
      for(let i=0;i<5;i++) mesh(parent,box,steel,-2.8+i*.43,1.35+(i%3)*.17,-5.22,.32,1.12+(i%3)*.34,.04);
      mesh(parent,box,trim,-1.85,1.9,-5.16,.055,2.15,.06);
      mesh(parent,box,trim,-1.85,1.9,-5.16,2.3,.055,.06);
      mesh(parent,box,wood,2.2,.55,-2.8,1.4,1.1,.65);
      mesh(parent,box,orange,2.2,1.13,-2.8,.5,.06,.38);
      const shade=paint(0x5d495b);
      for(let i=0;i<5;i++)mesh(parent,box,shade,-3.22,1.7,-4.5+i*.22,.08,2.9,.12);
      mesh(parent,box,trim,2.13,.31,-3.8,1.65,.62,.7);
      mesh(parent,box,wall,2.13,.67,-4.07,1.6,.18,.18);
      mesh(parent,box,steel,2.1,2.67,-5.25,1.6,.055,.12);
      for(let i=0;i<3;i++)mesh(parent,box,trim,1.55+i*.55,2.88,-5.27,.42,.4,.06);
    }
  }
  if (type === 'tunnel' || type === 'chamber') {
    for (let n = 0; n < 5; n++) {
      const z = .6 - n * 2.2;
      mesh(parent, hoop, steel, 0, 1.16, z, 2.07, 2.45, .83);
      for (const side of [-1, 1]) {
        mesh(parent, box, dark, side * 2.14, .86, z - .95, .2, 1.81, 2.18);
        mesh(parent, box, cyan, side * 1.98, .47, z - .95, .05, .051, .76);
      }
    }
  }
  if (type === 'archive') {
    for (let n = 0; n < 6; n++) {
      const x = (n % 2 ? -1 : 1) * 2.5;
      const z = -2.2 - (n >> 1) * 1.65;
      mesh(parent, box, steel, x, 1.7, z, .74, 3.35, .84);
      for (let k = 0; k < 5; k++)
        mesh(parent, box, k === 2 ? orange : cyan, x, .52 + k * .49, z + .43, .48, .06, .034);
    }
    mesh(parent, hoop, steel, 0, 2.31, -5, 1.83);
  }
  if (type === 'dock') {
    for (const x of [-2.13, 2.13]) {
      for (let i = 0; i < 5; i++) {
        const z = 1.8 - i * 2.8;
        mesh(parent, pipe, dark, x, 2.48, z, .19, 5.1, .19);
        mesh(parent, box, steel, 0, 4.87, z, 5, .2, .41);
      }
    }
    mesh(parent, box, dark, .75, .077, -2.3, 1.55, .2, 2.1);
  }
  if (type === 'chamber') {
    mesh(parent, box, steel, 0, 2.88, -1.3, 3.85, .19, 3.65);
    mesh(parent, box, dark, 0, .32, -1.12, 2, .29, 1.8);
    const mist = mesh(parent, box, new T.MeshBasicMaterial({
      color: 0x75d9f2, transparent: true, opacity: .19, depthWrite: false,
    }), 0, .54, -.97, 3.65, .025, 4.1);
    mist.renderOrder = 3;
    mesh(parent, box, orange, 0, 2.72, -1.1, .65, .025, .06);
  }
}

function makeCity(parent, palette) {
  const windows = [];
  for (let i = 0; i < 10; i++) {
    const z = -1.8 - i * 1.82;
    const x = (i % 2 ? -1 : 1) * (2.65 + (i % 3) * .73);
    const height = 1.5 + (i * 7 % 10) * .29;
    mesh(parent, box, palette.stone, x, height / 2, z, 1.18, height, 1.16);
    mesh(parent, ball, palette.steel, x, height, z, .61, .54, .59);
    const lamp = paint(0x0a2028, { emissive: 0x6fffd4, emissiveIntensity: .035 });
    for (let y = .56; y < height; y += .54)
      mesh(parent, box, lamp, x, y, z + .585, .45, .19, .034);
    const top = mesh(parent, ball, lamp, x, height + .44, z, .072);
    windows.push({ lamp, top });
  }
  return windows;
}

function phoneMaterial(mode) {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=256;
  const ctx=canvas.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,128,256);bg.addColorStop(0,'#152539');bg.addColorStop(1,'#264b63');
  ctx.fillStyle=bg;ctx.fillRect(0,0,128,256);
  if(mode==='off'){ctx.fillStyle='#10151b';ctx.fillRect(0,0,128,256);}
  else{
    ctx.fillStyle='#9cd9da';ctx.font='bold 15px sans-serif';ctx.textAlign='center';
    ctx.fillText('23:50',64,27);
    ctx.fillStyle='#dde5eb';ctx.font='11px sans-serif';
    ctx.fillText(mode==='connected'?'EM LIGAÇÃO':'CHAMADA',64,77);
    ctx.font='bold 15px sans-serif';ctx.fillText(mode==='self'?'SEU NÚMERO':mode==='sister'?'IRMÃ':mode==='connected'?'00:10':'DESCONHECIDO',64,104);
    ctx.strokeStyle='#85ecb6';ctx.lineWidth=3;ctx.beginPath();ctx.arc(64,190,24,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#85ecb6';ctx.font='bold 20px sans-serif';ctx.fillText('☎',64,197);
    ctx.fillStyle='#c5e4ee';ctx.font='10px sans-serif';ctx.fillText(mode==='connected'?'CONECTADO':'ATENDER',64,235);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map,toneMapped:false});
}
function objects(scene, palette) {
  const { steel, dark, cyan, orange } = palette;
  const beacon = group(scene, .93, 0, -.85);
  mesh(beacon, pipe, dark, 0, .36, 0, .25, .75, .25);
  const beaconLamp = mesh(beacon, ball, cyan, 0, .85, 0, .19);
  const gate = group(scene, 0, 0, -.64);
  mesh(gate, hoop, steel, 0, 1.23, 0, 1.3);
  const door = group(gate);
  mesh(door, box, dark, 0, 1.22, 0, 2.13, 2.32, .22);
  for (const x of [-.73, .73]) mesh(door, box, steel, x, 1.21, .112, .07, 2.03, .027);
  const lock = mesh(door, ball, orange, .03, 1.59, .122, .057);
  const button = group(scene, .13, 0, -.65);
  mesh(button, box, dark, 0, .76, 0, .86, 1.49, .59);
  mesh(button, box, steel, 0, 1.52, 0, 1.05, .43, .49);
  const cap = mesh(button, pipe, glow(0xff6252), .037, 1.59, .27, .092, .076, .092);
  cap.rotation.x = pi / 2;
  const screen = mesh(button, box, cyan, -.24, 1.55, .25, .21, .15, .018);
  for (let i = 0; i < 4; i++) mesh(button, box, dark, -.325 + i * .052, 1.55, .267, .018, .033 + i * .017, .010);
  const network = group(scene, 0, .14, -1.55);
  mesh(network, pipe, steel, 0, .62, 0, .29, 1.25, .29);
  const signal = mesh(network, hoop, cyan, 0, 1.4, 0, .61);
  const fuse = group(scene);
  const copper = paint(0xb37e49,{metalness:.74,roughness:.36});
  const ceramic = paint(0xbfbdac,{roughness:.52});
  const live = paint(0xed6635,{emissive:0xff4a18,emissiveIntensity:2.6});
  mesh(fuse,pipe,ceramic,0,0,0,.049,.31,.049).rotation.z=pi/2;
  for(const side of [-1,1])mesh(fuse,pipe,copper,side*.143,0,0,.058,.067,.058).rotation.z=pi/2;
  mesh(fuse,ball,live,.055,.04,.041,.021,.021,.015);
  const fusebox=group(scene);
  mesh(fusebox,box,steel,0,-.52,-.17,.77,1.92,.45);
  mesh(fusebox,box,dark,0,-.01,-.095,.61,.33,.43);
  mesh(fusebox,box,orange,0,.12,.137,.47,.022,.018);
  for(const side of [-1,1])mesh(fusebox,box,copper,side*.164,0,.011,.07,.108,.16);
  const radio = group(scene);
  mesh(radio, box, dark, 0, 0, 0, .29, .22, .13);
  const radioSignal=paint(0x99c9bd,{emissive:0x69d1bf,emissiveIntensity:2.1});
  mesh(radio,ball,dark,.086,.023,.077,.037,.030,.017);
  const radioLamp = mesh(radio, ball, radioSignal, .086, .023, .087, .025);
  mesh(radio, pipe, steel, -.09, .14, 0, .015, .144, .014);
  mesh(radio,box,steel,-.056,.037,.074,.128,.047,.013);
  for(let i=0;i<4;i++) mesh(radio,box,steel,-.05,-.032-i*.013,.074,.125,.005,.009);
  const buoy = group(scene);
  mesh(buoy, hoop, orange, 0, 0, 0, .46).rotation.x = pi / 2;
  mesh(buoy, hoop, cyan, 0, .026, 0, .39).rotation.x = pi / 2;
  mesh(buoy, box, steel, .41, 0, 0, .23, .15, .15);
  const beam = group(scene, -1.1, 1.3, .2);
  mesh(beam, box, steel, 0, 0, 0, .11, .13, 1.25);
  const hatch = group(scene, .52, .10, -1.05);
  mesh(hatch, box, dark, 0, 0, 0, 1.31, .21, 1.14);
  mesh(hatch, hoop, cyan, 0, .15, 0, .64).rotation.x = pi / 2;
  const handhold = group(scene, -.63, 1.62, .45);
  mesh(handhold, hoop, steel, 0, 0, 0, .19);
  const phone = group(scene);
  mesh(phone,box,dark,0,0,0,.17,.32,.055);
  const phoneMaterials=Object.fromEntries(['incoming','self','connected','sister','off'].map(m=>[m,phoneMaterial(m)]));
  const phoneScreen = mesh(phone,box,phoneMaterials.incoming,0,.015,.031,.145,.258,.006);
  mesh(phone,box,steel,0,-.134,.034,.049,.018,.007);
  const roomdoor=group(scene);
  mesh(roomdoor,box,steel,-.73,1.22,0,.13,2.44,.18);
  mesh(roomdoor,box,steel,.73,1.22,0,.13,2.44,.18);
  mesh(roomdoor,box,steel,0,2.44,0,1.58,.15,.18);
  const hinge=group(roomdoor,-.66,0,0);
  mesh(hinge,box,paint(0x654d47),.66,1.15,0,1.3,2.28,.13);
  mesh(hinge,box,steel,.
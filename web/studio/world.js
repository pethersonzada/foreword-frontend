import {createForewordRenderer} from './render-engine.js';
import * as T from 'three';
import { createDirectedWorld } from './directed-world.js';
import { makeSet } from './sets.js';

const palettes = {
  ocean: { sky: 0x082737, ground: 0x174453, stone: 0x40757c, shade: 0x173849, glow: 0x79ffdb, sun: 0x79d8ff, far: 37 },
  space: { sky: 0x17162d, ground: 0x372c58, stone: 0x766093, shade: 0x251c41, glow: 0x8deaff, sun: 0xffb4e0, far: 50 },
  forest: { sky: 0x102e31, ground: 0x294640, stone: 0x587447, shade: 0x25372a, glow: 0xd7ff86, sun: 0xffcc7c, far: 44 },
  desert: { sky: 0x413450, ground: 0xa56555, stone: 0xbd8966, shade: 0x6d4450, glow: 0xffd185, sun: 0xffd0a4, far: 62 },
  city: { sky: 0x292341, ground: 0x494058, stone: 0x675780, shade: 0x302840, glow: 0xffa674, sun: 0xffb9b6, far: 53 },
  lab: { sky: 0x15263a, ground: 0x345169, stone: 0x527a8b, shade: 0x243347, glow: 0x95ffe2, sun: 0xe5f2ff, far: 36 },
};

const sphere = new T.SphereGeometry(1, 20, 12);
const rock = new T.IcosahedronGeometry(1, 0);
const box = new T.BoxGeometry(1, 1, 1);
const column = new T.CylinderGeometry(1, 1, 1, 10);
const tapered = new T.CylinderGeometry(.34, 1, 1, 9);
const archGeometry = new T.TorusGeometry(1, .14, 8, 24, Math.PI);
const ringGeometry = new T.TorusGeometry(1, .027, 6, 32);

function prng(value) {
  let seed = 2166136261;
  for (const character of value) seed = Math.imul(seed ^ character.codePointAt(0), 16777619);
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
}
const paint = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: .85, ...options });
const light = (color) => new T.MeshBasicMaterial({ color });

function mesh(parent, shape, material, x, y, z, sx, sy = sx, sz = sx) {
  const item = new T.Mesh(shape, material);
  item.position.set(x, y, z);
  item.scale.set(sx, sy, sz);
  parent.add(item);
  return item;
}

function joint(parent, x, y, z) {
  const group = new T.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

// Continuous, authored profiles keep the joint layout and avoid the "stacked balls" silhouette.
const profile=(points,segments=24)=>new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),segments);
const faceGeometry=profile([[0,-.285],[.095,-.274],[.16,-.243],[.211,-.177],[.25,-.077],[.269,.025],[.266,.12],[.229,.218],[.13,.282],[0,.305]],36);
const torsoGeometry=profile([[0,-.455],[.20,-.445],[.272,-.32],[.248,-.17],[.267,.02],[.317,.21],[.30,.31],[.227,.395],[.124,.46],[0,.47]],28);
const limbGeometry=profile([[0,-.52],[.71,-.48],[.92,-.35],[.98,-.12],[1,.12],[.91,.32],[.66,.46],[0,.52]],20);
const actorSphere=new T.SphereGeometry(1,28,18);
const toonRamp = new T.DataTexture(new Uint8Array([72,119,164,211,255]),5,1,T.RedFormat);
toonRamp.minFilter=toonRamp.magFilter=T.NearestFilter;toonRamp.needsUpdate=true;
export function actor(scene, world, design, articulated = false) {
  const base = joint(scene, 0, 0, 0);
  const civilian=!['space','ocean'].includes(world);
  const fabric=color=>paint(color,{roughness:.88,metalness:0});
  const suit=fabric(design?.suit??0xe48a46),panel=fabric(civilian?0xd8c7ae:0xffc774),boot=fabric(0x1e2e49);
  const seams=fabric(civilian?new T.Color(design?.suit??0x44596e).multiplyScalar(.67):0x344960),skin=paint(design?.skin??0xb97657,{roughness:.92}),hair=new T.MeshToonMaterial({color:design?.hair??0x2b243f,gradientMap:toonRamp});
  const eyeWhite = light(0xffeed8), pupils = light(0x1a263a);
  // Keep the original rig anchors: only silhouettes and surface details change.
  mesh(base, torsoGeometry, suit, 0, 1.42, 0, 1,1,.75);
  mesh(base, actorSphere, panel, 0, 1.54, .211, civilian?.105:.22, .25, civilian?.033:.075);
  if(civilian){for(const side of [-1,1]){mesh(base,box,seams,side*.12,1.61,.226,.075,.31,.022).rotation.z=side*-.29;mesh(base,box,seams,side*.16,1.35,.212,.09,.016,.014);}
    for(let i=0;i<3;i++)mesh(base,actorSphere,boot,.015,1.46-i*.08,.245,.014,.014,.008);
    mesh(base,box,seams,0,1.42,.238,.022,.25,.012);
  }
  mesh(base, column, boot, 0, 1.19, 0, .285, .11, .25);
  mesh(base, sphere, seams, 0, 1.82, 0, .245, .115, .21);
  if(!civilian){mesh(base,sphere,boot,0,1.48,-.24,.24,.38,.12);mesh(base,box,light(0x7effe2),-.105,1.56,.253,.04,.045,.018);}

  const head = joint(base, 0, 2.025, .015);
  mesh(head, faceGeometry, skin, 0, 0, .02, 1,1,.91);
  mesh(head, actorSphere, hair, 0, .105, -.055, .29, .25, .23);
  mesh(head, sphere, hair, -.126, .178, .139, .15, .094, .09).rotation.z = .35;
  if (design?.hairStyle === 'crest')
    mesh(head, sphere, hair, -.042, .234, .091, .19, .094, .12).rotation.z = -.27;
  if(design?.hairStyle==='bob')for(const side of [-1,1])mesh(head,sphere,hair,side*.228,-.027,-.04,.09,.23,.16);
  if(design?.hairStyle==='bun')mesh(head,sphere,hair,.02,.233,-.17,.14,.14,.13);
  if(design?.hairStyle==='curly')for(let i=0;i<7;i++){const a=i*Math.PI/6;mesh(head,sphere,hair,Math.cos(a)*.22,.16+Math.sin(a)*.11,-.015,.11,.11,.115);}
  mesh(head, sphere, skin, -.28, -.014, 0, .052, .074, .057);
  mesh(head, sphere, skin, .28, -.014, 0, .052, .074, .057);
  const eyebrows = [], irises=[];
  const eyes = [-1, 1].map(side => {
    const eye = joint(head, side * .092, .025, .255);
    mesh(eye, sphere, eyeWhite, 0, 0, 0, .051, .06, .016);
    const iris=joint(eye,.007,-.003,.014);irises.push(iris);
    mesh(iris, sphere, pupils, 0,0,0, .021, .032, .009);
    mesh(iris, sphere, eyeWhite, -.006,.011,.007,.006,.008,.003);
    eyebrows.push(mesh(head, actorSphere, hair, side * .093, .118, .257, .043, .011, .008));
    return eye;
  });
  mesh(head, actorSphere, skin, 0, -.04, .265, .039, .046, .031);
  const mouth = mesh(head, sphere, paint(0x603b43), 0, -.112, .242, .060, .019, .012);
  if (world === 'ocean' || world === 'space') {
    const glass = new T.MeshPhysicalMaterial({
      color: 0xb5f6ff, roughness: .18, transparent: true, opacity: .15, depthWrite: false,
    });
    mesh(head, sphere, glass, 0, .015, .058, .342, .355, .32);
    mesh(head, torus(.312, .033), seams, 0, -.228, 0, 1).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      mesh(head, sphere, panel, side * .31, -.055, -.021, .07, .112, .102);
    }
  }
  const arms = [], legs = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(base, side * .32, 1.65, 0);
    mesh(shoulder, actorSphere, civilian?suit:panel, 0, -.032, 0, civilian?.106:.137, .123, civilian?.105:.132);
    mesh(shoulder, limbGeometry, suit, 0, -.185, 0, .111, .392, .105);
    const elbow = joint(shoulder, 0, -.37, 0);
    mesh(elbow, actorSphere, civilian?suit:seams, 0, 0, 0, .098, .095, .094);
    mesh(elbow, limbGeometry, suit, 0, -.135, 0, .098, .308, .094);
    const wrist = joint(elbow, 0, -.29, 0);
    const palm = mesh(wrist, sphere, civilian?skin:boot, 0, 0, 0, .093, .089, .090);
    let finger;
    if (articulated) {
      finger = joint(wrist, .015, -.04, 0);
      mesh(finger, sphere, civilian?skin:panel, 0, -.034, 0, .037, .066, .039);
      for (let digit = 0; digit < 3; digit++)
        mesh(wrist, sphere, civilian?skin:boot, (digit - 1) * .04, -.059, .034, .024, .036, .031);
    }
    arms.push({ shoulder, elbow, wrist, palm, finger });

    const hip = joint(base, side * .156, 1.04, 0);
    mesh(hip, limbGeometry, suit, 0, -.20, 0, .139, .435, .128);
    const knee = joint(hip, 0, -.405, 0);
    mesh(knee, actorSphere, civilian?suit:panel, 0, -.008, civilian?.012:.055, .113, .112, .104);
    mesh(knee, limbGeometry, civilian?suit:seams, 0, -.212, 0, .109, .447, .106);
    mesh(knee, sphere, boot, 0, -.482, .08, .123, .12, .229);
    legs.push({ hip, knee });
  }
  return { base, head, eyes, eyebrows, irises, mouth, arms, legs };
}

function torus(radius, tube) {
  return new T.TorusGeometry(radius, tube, 8, 24);
}

function buildings(scene, type, p, random) {
  const masonry = paint(p.stone), trim = paint(p.shade), glass = paint(p.glow, {
    emissive: p.glow, emissiveIntensity: .38,
  });
  const path = type === 'ocean' ? -1.7 : -2.5;
  for (let index = 0; index < 12; index += 1) {
    const side = index % 2 === 0 ? -1 : 1;
    const x = side * (3.65 + random() * 4.4);
    const z = path - Math.floor(index / 2) * 3.6 - random() * 1.25;
    const h = 1.9 + random() * 4.9;
    if (type === 'forest') {
      mesh(scene, tapered, trim, x, h / 2, z, .33, h, .35);
      for (let n = 0; n < 3; n += 1)
        mesh(scene, rock, masonry, x + (n - 1) * .59, h + n * .56, z, 1.22, 1.57, 1.03);
      continue;
    }
    const form = type === 'desert' ? tapered : box;
    mesh(scene, form, masonry, x, h / 2, z, 1.16, h, 1.28);
    mesh(scene, box, trim, x, h + .11, z, 1.31, .22, 1.39);
    if (type === 'ocean') mesh(scene, sphere, masonry, x, h, z, .66, .70, .71);
    for (let y = 1; y < h - .2; y += .79) {
      mesh(scene, box, glass, x, y, z + .65, .37, .29, .021);
      if (type === 'ocean') mesh(scene, sphere, glass, x, y + .13, z + .662, .185, .16, .014);
    }
  }
  for (const [x, z, size] of [[-2.5, -4, .76], [2.8, -7, 1.1], [-1.8, -10.6, 1.18]]) {
    const y = 1.4 * size;
    mesh(scene, archGeometry, masonry, x, y, z, size);
    for (const side of [-1, 1]) {
      mesh(scene, column, masonry, x + side * size, y / 2, z, .15 * size, y, .17 * size);
      mesh(scene, box, trim, x + side * size, .09, z, .47 * size, .18, .47 * size);
    }
  }
  return glass;
}

function ground(scene, type, p, random) {
  mesh(scene, box, paint(p.ground), 0, -.18, -12, 115, .30, 88).receiveShadow = true;
  const stones = paint(p.shade), detail = paint(p.stone);
  const bits = new T.InstancedMesh(rock, stones, 43);
  const helper = new T.Object3D();
  for (let index = 0; index < bits.count; index += 1) {
    const x = (random() < .5 ? -1 : 1) * (2 + random() * 15);
    const z = 2 - random() * 35;
    const size = .06 + random() * .55;
    helper.position.set(x, size * .1, z);
    helper.rotation.set(.1, random() * Math.PI, .22);
    helper.scale.set(size, size * .62, size * 1.25);
    helper.updateMatrix();
    bits.setMatrixAt(index, helper.matrix);
  }
  scene.add(bits);
  for (let index = 0; index < 12; index += 1) {
    const z = 1.2 - index * 1.45;
    mesh(scene, box, detail, .12 * Math.sin(index), -.01, z, 2.75, .05, .91);
  }
  if (type === 'ocean') {
    for (let index = 0; index < 15; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const blade = mesh(scene, tapered, detail, side * (2.1 + random() * 3), .48, 1 - random() * 15,
        .10, .8 + random() * .85, .085);
      blade.rotation.z = side * (.13 + random() * .25);
    }
  }
}

function marker(scene, p) {
  const pedestal = paint(p.shade);
  const base = new T.Group();
  scene.add(base);
  mesh(base, column, pedestal, .78, .105, -1.65, .59, .21, .59);
  mesh(base, tapered, pedestal, .78, .58, -1.65, .49, .88, .49);
  mesh(base, column, paint(p.stone), .78, 1.01, -1.65, .44, .19, .44);
  const node = joint(base, .78, 1.5, -1.65);
  const gem = mesh(node, new T.IcosahedronGeometry(1, 1), paint(p.glow, {
    emissive: p.glow, emissiveIntensity: .55, roughness: .34, metalness: .3,
  }), 0, 0, 0, .27, .36, .27);
  const rings = [-.62, .66].map(angle => {
    const ring = mesh(node, ringGeometry, light(p.glow), 0, 0, 0, .48);
    ring.rotation.x = angle;
    return ring;
  });
  return { base, node, gem, rings };
}

function particles(scene, p, random, count) {
  const xyz = new Float32Array(count * 3);
  for (let n = 0; n < count; n += 1) {
    xyz[n * 3] = (random() - .5) * 26;
    xyz[n * 3 + 1] = random() * 10 + .13;
    xyz[n * 3 + 2] = 4 - random() * 30;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(xyz, 3));
  const stars = new T.Points(geometry, new T.PointsMaterial({
    color: p.glow, size: .035, transparent: true, opacity: .62, depthWrite: false,
  }));
  scene.add(stars);
  return stars;
}

// Fixed cuts leave room for both the character and the world in a vertical frame.
const shots = {
  arrive: [[6.5, 4.35, 9.8], [5.55, 3.75, 8.65], [-.30, 1.75, -1.95]],
  search: [[-4.5, 2.9, 5.15], [-3.45, 2.45, 4.55], [0, 1.56, -1]],
  reach: [[3.14, 2.86, 6.27], [2.51, 2.45, 5.55], [.05, 1.45, -.90]],
  reveal: [[-5.25, 3.15, 5.7], [-5.8, 4.55, 7.6], [.25, 2.13, -2.1]],
  leave: [[5.2, 3.1, 6.95], [6.5, 4.25, 9.
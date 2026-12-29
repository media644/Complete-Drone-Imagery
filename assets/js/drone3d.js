/* Complete Drone Imagery — real-time 3D drone (Three.js)
   The drone is a grey folding camera drone with a twin spotlight on top: a 3D model
   made from a photo of the real thing (assets/models/drone-v2.glb), in its real colours,
   with spinning rotors, navigation lights and the glow of its lights added in code.
   Until the model has downloaded the logo shows; if it can't load, a drone modelled in
   code stands in. Its spotlights stay off while the page sits at the top, and switch
   on once the visitor starts to scroll.

   Two modes, chosen by markup:
   - data-drone="home"   One fixed, full-screen canvas. The drone hovers in the hero
                         ([data-drone-hero]); once you scroll, its spotlights shine
                         out to one side, then it flies into a top-down view inside radar rings at
                         [data-drone-anchor] as you scroll, and hides once
                         [data-drone-cover] slides over it.
   - data-drone="inline" A canvas inside that element (inner page headers), the spotlights
                         lighting up the dotted ground beside it.
   - Flight (every page with a drone, every screen size): as you scroll, the drone
                         flies down the page with the sections, keeping to one side of a
                         section and drifting across to the other side before each
                         boundary, until it lands on the logo in the footer. No line is
                         drawn; it casts a soft shadow on the page. A spring follows the
                         scroll so it never darts, it turns smoothly to face where it's
                         going and slowly turns on the spot while hovering. On the home
                         page it leaves its side for the drone hub in the services
                         section and settles, larger, in the middle of it. At each
                         boundary the light on the section above dies, the drone turns
                         its spotlights on the next section (each service on its own on
                         the services page), both beams meet on one spot in a pool of
                         light, and the section lights up from that spot outwards, so
                         one section shows at a time.
   - Handoff: there is only ever one drone. When you start scrolling, the page drone
                         (the home drone once it has settled in the radar rings, or the
                         header drone on other pages) leaves its spot and flies onto the
                         route, shrinking as it goes. Scroll back up and it flies home.

   If WebGL or the CDN isn't available, the logo image inside each stage stays visible. */

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------------------------------------------------------------------------
   Model: a modern folding camera drone in dark graphite, the shape of today's
   flagship folding drones, with a pair of spotlights on a swivel mount on top.
   The body is one smooth shell lofted from rounded cross sections. Nose is +Z,
   up is +Y.
   ------------------------------------------------------------------------- */

// The shell, from the back (t = 0) to the nose (t = 1): how wide it is, and where its
// top and bottom are. It is broadest at the shoulders where the front arms fold out,
// high and flat over the battery, and slopes down at the front to a dark glass face.
const SHELL = {
  z: (t) => -1.5 + 2.95 * t,
  w: (t) => 0.5 + 0.13 * smooth(0, 0.6, t) - 0.2 * smooth(0.7, 1, t),
  top: (t) => 0.36 + 0.08 * smooth(0, 0.3, t) - 0.3 * Math.pow(smooth(0.58, 1, t), 1.15),
  bot: (t) => -0.34 + 0.1 * smooth(0.78, 1, t),
};
const SQ = 0.56; // how square the cross sections are: 1 is round, lower is squarer
const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
// rounds off the ends of the shell: squarer at the back, a blunt rounded nose
const endCap = (t, k) => {
  const kk = t < 0.5 ? k * 1.5 : k * 0.85;
  return Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), kk)), 1 / kk);
};
/* A piece of the shell's surface: t0..t1 along it, a0..a1 round it (0 is the right
   side, PI/2 the top), standing grow units proud of it (for seams, panels and vents) */
function shellGeometry(t0, t1, a0, a1, grow, rings, segs) {
  const whole = t0 === 0 && t1 === 1 && a1 - a0 >= Math.PI * 2;
  const pos = [];
  const idx = [];
  const ringN = whole ? segs : segs + 1;
  for (let i = 0; i <= rings; i++) {
    const s = i / rings;
    // rings bunch up toward the ends of the whole shell, where it curves fastest
    const t = whole ? 0.5 - 0.5 * Math.cos(Math.PI * s) : t0 + (t1 - t0) * s;
    const cw = endCap(t, 5), ch = endCap(t, 4);
    const w = SHELL.w(t) * cw + grow;
    const top = SHELL.top(t), bot = SHELL.bot(t);
    const c = (top + bot) / 2;
    const hh = ((top - bot) / 2) * ch + grow;
    for (let j = 0; j < ringN; j++) {
      const a = a0 + ((a1 - a0) * j) / segs;
      pos.push(w * spow(Math.cos(a), SQ), c + hh * spow(Math.sin(a), SQ), SHELL.z(t));
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const j1 = whole ? (j + 1) % segs : j + 1;
      const a = i * ringN + j, b = i * ringN + j1, c = (i + 1) * ringN + j, d = (i + 1) * ringN + j1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// a point on the shell's surface, for placing parts on it
function onShell(t, a, grow = 0) {
  const w = SHELL.w(t) * endCap(t, 5) + grow;
  const top = SHELL.top(t), bot = SHELL.bot(t);
  const hh = ((top - bot) / 2) * endCap(t, 4) + grow;
  return new THREE.Vector3(w * spow(Math.cos(a), SQ), (top + bot) / 2 + hh * spow(Math.sin(a), SQ), SHELL.z(t));
}

function buildCodedDrone() {
  const M = {
    shell: new THREE.MeshPhysicalMaterial({ color: 0x2b2d30, roughness: 0.55, metalness: 0.05, clearcoat: 0.22, clearcoatRoughness: 0.35, envMapIntensity: 0.65 }),
    panel: new THREE.MeshPhysicalMaterial({ color: 0x202124, roughness: 0.6, metalness: 0.05, clearcoat: 0.15, clearcoatRoughness: 0.4, envMapIntensity: 0.65 }),
    trim: new THREE.MeshPhysicalMaterial({ color: 0x131416, roughness: 0.55, metalness: 0.1, clearcoat: 0.2, clearcoatRoughness: 0.4, envMapIntensity: 0.7 }),
    graphite: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.45, metalness: 0.35 }),
    gloss: new THREE.MeshPhysicalMaterial({ color: 0x070707, roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xc4c4c4, roughness: 0.22, metalness: 1, envMapIntensity: 1.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.02, metalness: 0.9, clearcoat: 1 }),
    // the lamps' black anodised aluminium, whose fins catch the light
    anod: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.32, metalness: 0.8, envMapIntensity: 1.3 }),
    blade: new THREE.MeshStandardMaterial({ color: 0x3c3e42, roughness: 0.4, metalness: 0.08, transparent: true, opacity: 0.95 }),
    led: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    ledDim: new THREE.MeshBasicMaterial({ color: 0x8a8a8a }),
    glow: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...LIGHT, opacity: 0.8, toneMapped: false }),
    strobe: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...LIGHT, opacity: 0, toneMapped: false }),
    blur: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide }),
    tip: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    // the spotlights' faces: dark glass that glows white when the lights are on
    lamp: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.12, metalness: 0.7, emissive: 0xffffff, emissiveIntensity: 0 }),
    flare: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...LIGHT, opacity: 0, toneMapped: false })
  };

  const drone = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, to = drone) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    to.add(m);
    return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // a sturdy arm from a to b that narrows toward its tip
  function arm(a, b, w0, w1, h) {
    const len = a.distanceTo(b);
    const g = new RoundedBoxGeometry(1, h, len, 3, h * 0.4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getZ(i) / len + 0.5; // 0 at the body, 1 at the motor
      p.setX(i, p.getX(i) * lerp(w0, w1, u));
      p.setY(i, p.getY(i) * lerp(1, 0.8, u));
    }
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, M.shell);
    mesh.position.lerpVectors(a, b, 0.5);
    mesh.lookAt(b);
    drone.add(mesh);
    return mesh;
  }
  const shellPart = (t0, t1, a0, a1, grow, mat, rings = 8, segs = 24) => add(shellGeometry(t0, t1, a0, a1, grow, rings, segs), mat);

  /* Body */
  add(shellGeometry(0, 1, 0, Math.PI * 2, 0, 72, 64), M.shell);
  // the battery over the back half, set off by a fine seam, with grip ridges at its end
  shellPart(0.46, 0.464, 0.06 * Math.PI, 0.94 * Math.PI, 0.004, M.trim, 1, 40);
  shellPart(0.03, 0.46, 0.27 * Math.PI, 0.73 * Math.PI, 0.002, M.panel, 16, 24);
  for (let k = 0; k < 4; k++) shellPart(0.05 + k * 0.022, 0.06 + k * 0.022, 0.33 * Math.PI, 0.67 * Math.PI, 0.006, M.trim, 1, 16);
  // the dark glass face over the nose, with the forward sensors in it
  shellPart(0.84, 1, 0.03 * Math.PI, 0.97 * Math.PI, 0.004, M.gloss, 16, 32);
  [0.3, 0.7].forEach((a) => {
    const p = onShell(0.93, a * Math.PI, 0.008);
    add(new THREE.SphereGeometry(0.05, 20, 14), M.glass, p.x, p.y, p.z);
  });
  // vents along each side
  [[-0.1, 0.1], [0.9, 1.1]].forEach(([a, b]) => shellPart(0.28, 0.42, a * Math.PI, b * Math.PI, 0.003, M.trim, 8, 10));
  // a darker belly with the downward sensors and a landing light
  shellPart(0.08, 0.84, 1.2 * Math.PI, 1.8 * Math.PI, 0.003, M.panel, 20, 20);
  [0.36, 0.54].forEach((t) => {
    const p = onShell(t, 1.5 * Math.PI, 0.006);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 24), M.glass, p.x, p.y, p.z);
  });
  const lp = onShell(0.45, 1.5 * Math.PI, 0.006);
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16), M.led, lp.x, lp.y, lp.z);
  // backward sensors and the status light on the back
  [0.34, 0.66].forEach((a) => {
    const p = onShell(0.014, a * Math.PI, 0.004);
    add(new THREE.SphereGeometry(0.04, 16, 12), M.glass, p.x, p.y, p.z);
  });
  add(new THREE.SphereGeometry(0.028, 12, 8), M.led, 0, 0.02, SHELL.z(0) + 0.01);

  /* Folding arms: the front pair swing forward from high on the shoulders and stand on
     long legs, the back pair swing back from low under the body */
  const R = 1.3; // propeller radius
  const props = [];
  const arms = [
    // [hinge, motor, spin direction, front?]
    [V(0.56, 0.2, 0.78), V(1.86, 0.27, 1.42), 1, true],
    [V(-0.56, 0.2, 0.78), V(-1.86, 0.27, 1.42), -1, true],
    [V(0.44, -0.24, -0.98), V(1.9, -0.1, -1.66), -1, false],
    [V(-0.44, -0.24, -0.98), V(-1.9, -0.1, -1.66), 1, false]
  ];
  arms.forEach(([a, b, dir, front]) => {
    arm(a, b, 0.27, 0.17, 0.15);
    const out = Math.atan2(b.x - a.x, b.z - a.z); // the way the arm points
    const outV = V(Math.sin(out), 0, Math.cos(out));
    // the hinge where it folds
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.17, 28), M.panel, a.x, a.y, a.z);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.175, 16), M.trim, a.x, a.y, a.z);
    // motor pod blending out of the arm, the motor bell on top
    add(new THREE.CylinderGeometry(0.17, 0.19, 0.2, 36), M.shell, b.x, b.y, b.z);
    add(new THREE.CylinderGeometry(0.155, 0.165, 0.07, 36), M.trim, b.x, b.y + 0.13, b.z);
    add(new THREE.TorusGeometry(0.158, 0.008, 8, 40), M.silver, b.x, b.y + 0.165, b.z).rotation.x = Math.PI / 2;
    let ledAt;
    if (front) {
      // a long blade of a leg under each front motor (it holds the antenna), narrowing
      // to its foot
      const L = 0.84;
      const g = new RoundedBoxGeometry(0.065, L, 0.22, 2, 0.028);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * lerp(1, 0.5, 0.5 - p.getY(i) / L));
      g.computeVertexNormals();
      const leg = add(g, M.shell, b.x, b.y - L / 2 - 0.02, b.z);
      leg.rotation.y = out;
      add(new THREE.SphereGeometry(0.05, 14, 10), M.trim, b.x, b.y - L - 0.01, b.z);
      ledAt = V(b.x, b.y - L * 0.78, b.z).addScaledVector(outV, 0.075);
    } else {
      // a short foot under each back motor
      const foot = add(new RoundedBoxGeometry(0.1, 0.13, 0.18, 2, 0.04), M.trim, b.x, b.y - 0.15, b.z);
      foot.rotation.y = out;
      ledAt = V(b.x, b.y - 0.12, b.z).addScaledVector(outV, 0.1);
    }

    // navigation lights: steady at the front, a double flash at the back
    const led = add(new THREE.SphereGeometry(0.035, 12, 8), front ? M.led : M.ledDim, ledAt.x, ledAt.y, ledAt.z);
    const halo = new THREE.Sprite(front ? M.glow : M.strobe);
    halo.position.copy(led.position);
    halo.scale.setScalar(front ? 0.32 : 0.7);
    drone.add(halo);

    const prop = new THREE.Group();
    prop.position.set(b.x, b.y + 0.22, b.z);
    prop.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.06, 20), M.trim));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.panel);
    cap.position.y = 0.03;
    prop.add(cap);
    const blades = new THREE.Group();
    const k = R / 1.2;
    for (let n = 0; n < 2; n++) {
      // a long, slim blade, widest near the root and swept toward a narrow tip
      const s = new THREE.Shape();
      s.moveTo(0.07, -0.03);
      s.bezierCurveTo(0.3 * k, -0.11, 0.78 * k, -0.09, 1.2 * k, -0.013);
      s.quadraticCurveTo(1.23 * k, 0.004, 1.2 * k, 0.017);
      s.bezierCurveTo(0.78 * k, 0.045, 0.3 * k, 0.066, 0.07, 0.03);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 16 });
      g.rotateX(-Math.PI / 2);
      const blade = new THREE.Mesh(g, M.blade);
      blade.rotation.x = 0.12 * dir;
      const pivot = new THREE.Group();
      pivot.add(blade);
      pivot.rotation.y = n * Math.PI;
      blades.add(pivot);
    }
    prop.add(blades);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.02, 64), M.blur);
    disc.rotation.x = -Math.PI / 2;
    prop.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.1, R + 0.02, 72), M.tip);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    prop.add(ring);
    drone.add(prop);
    props.push({ blades, dir });
  });

  /* Three axis gimbal camera under the nose: a wide main lens with two smaller ones
     beside it */
  const camY = -0.45, camZ = 1.2;
  add(new RoundedBoxGeometry(0.3, 0.1, 0.26, 2, 0.035), M.trim, 0, -0.27, 1.04);
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 20), M.panel, 0, -0.34, 1.08);
  // the yoke: across from the mount and down the right side to the roll motor
  add(new RoundedBoxGeometry(0.3, 0.045, 0.12, 2, 0.02), M.trim, 0.12, camY + 0.2, camZ - 0.06);
  add(new RoundedBoxGeometry(0.045, 0.24, 0.12, 2, 0.02), M.trim, 0.27, camY + 0.09, camZ - 0.06);
  [-1, 1].forEach((sx) => {
    const gm = add(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 24), M.panel, sx * 0.25, camY - 0.02, camZ);
    gm.rotation.z = Math.PI / 2;
  });
  add(new RoundedBoxGeometry(0.44, 0.31, 0.34, 5, 0.08), M.graphite, 0, camY - 0.02, camZ);
  const lens = (x, y, r, depth) => {
    const barrel = add(new THREE.CylinderGeometry(r, r * 1.08, depth, 36), M.trim, x, y, camZ + 0.17 + depth / 2);
    barrel.rotation.x = Math.PI / 2;
    const fz = camZ + 0.172 + depth;
    add(new THREE.CircleGeometry(r * 0.82, 36), M.glass, x, y, fz);
    add(new THREE.TorusGeometry(r * 0.9, r * 0.08, 8, 36), M.silver, x, y, fz - 0.002);
    add(new THREE.CircleGeometry(r * 0.38, 24), new THREE.MeshPhysicalMaterial({ color: 0x2a2a2a, roughness: 0, metalness: 1, clearcoat: 1 }), x, y, fz + 0.002);
    return fz;
  };
  const lensZ = lens(-0.07, camY - 0.01, 0.12, 0.06);
  lens(0.135, camY + 0.055, 0.055, 0.03);
  lens(0.135, camY - 0.075, 0.04, 0.025);
  // where the main camera lens is
  const lensMark = new THREE.Object3D();
  lensMark.position.set(-0.07, camY - 0.01, lensZ + 0.01);
  drone.add(lensMark);

  /* Twin spotlights on top: a control box between two finned lamps, on a pan and tilt
     mount clamped over the battery. The whole head swings to point both lamps wherever
     they're needed. */
  const lampZ = SHELL.z(0.52);
  const lampY = SHELL.top(0.52) + 0.02;
  add(new RoundedBoxGeometry(0.46, 0.04, 0.58, 3, 0.018), M.trim, 0, lampY, lampZ);
  [-1, 1].forEach((sx) => {
    // straps down each side, over the shell
    const p = onShell(0.52, sx > 0 ? 0.18 : Math.PI - 0.18, 0.012);
    const strap = add(new RoundedBoxGeometry(0.03, 0.32, 0.12, 2, 0.012), M.trim, p.x, p.y + 0.05, lampZ);
    strap.rotation.z = sx * 0.32;
  });
  add(new THREE.CylinderGeometry(0.13, 0.15, 0.07, 36), M.panel, 0, lampY + 0.055, lampZ);

  const head = new THREE.Group();
  head.position.set(0, lampY + 0.28, lampZ);
  drone.add(head);
  add(new THREE.CylinderGeometry(0.06, 0.075, 0.2, 24), M.trim, 0, -0.16, -0.02, head);
  add(new RoundedBoxGeometry(0.27, 0.2, 0.44, 3, 0.04), M.trim, 0, -0.01, -0.04, head);
  // a grille across the front of the box
  for (let n = 0; n < 3; n++) add(new RoundedBoxGeometry(0.19, 0.016, 0.012, 1, 0.006), M.anod, 0, -0.05 + n * 0.042, 0.182, head);
  const from = [];
  const flareAt = [];
  [-1, 1].forEach((sx) => {
    const g = new THREE.Group();
    g.position.set(sx * 0.31, 0.015, 0);
    head.add(g);
    const along = (geo, mat, z) => {
      const m = add(geo, mat, 0, 0, z, g);
      m.rotation.x = Math.PI / 2;
      return m;
    };
    along(new THREE.CylinderGeometry(0.13, 0.124, 0.6, 40), M.anod, 0);
    // cooling fins down the length of the lamp
    for (let n = 0; n < 11; n++) along(new THREE.CylinderGeometry(0.152, 0.152, 0.017, 40), M.anod, -0.27 + n * 0.034);
    along(new THREE.CylinderGeometry(0.155, 0.146, 0.07, 40), M.anod, 0.27);
    add(new THREE.CircleGeometry(0.128, 40), M.lamp, 0, 0, 0.3055, g);
    [0.09, 0.045].forEach((r) => add(new THREE.TorusGeometry(r, 0.006, 8, 40), M.silver, 0, 0, 0.308, g));
    // the bracket that holds it to the box
    add(new RoundedBoxGeometry(0.06, 0.08, 0.2, 2, 0.02), M.trim, -sx * 0.16, 0, -0.04, g);
    const f = new THREE.Object3D();
    f.position.z = 0.31;
    g.add(f);
    from.push(f);
    flareAt.push(g);
  });

  /* Normalise: centre the model and scale it to 1 unit wide */
  const box = new THREE.Box3().setFromObject(drone);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  drone.position.sub(centre);
  const rig = new THREE.Group();
  const norm = new THREE.Group();
  norm.scale.setScalar(1 / size.x);
  norm.add(drone);
  rig.add(norm);

  // the glow round each lamp face, added after measuring so it doesn't count toward the size
  const flares = flareAt.map((g) => {
    const s = new THREE.Sprite(M.flare);
    s.position.z = 0.33;
    s.scale.setScalar(0.75);
    s.visible = false;
    g.add(s);
    return s;
  });

  // at rest the lamps look straight ahead and a little down
  head.quaternion.setFromEuler(new THREE.Euler(0.12, 0, 0, "YXZ"));
  const lamp = {
    head, from, flares,
    rest: head.quaternion.clone(), cur: head.quaternion.clone(), want: new THREE.Quaternion(),
    set(s) {
      M.lamp.emissiveIntensity = 2.6 * s;
      M.flare.opacity = 0.9 * s;
      flares.forEach((f) => { f.visible = s > 0.002; });
    },
  };

  return { rig, props, materials: M, lensMark, lamp, span: 0.5 };
}

/* ---------------------------------------------------------------------------
   The drone from the 3D model. Its nose (the camera, with the twin spotlight above it)
   faces +X in the file, so it is turned to face +Z like the rest of this code. The
   file's propellers were left out so rotors can be added here that spin.
   ------------------------------------------------------------------------- */
// Two copies made from drone.glb, the full original: same shape, smaller pictures and
// whole-number coordinates. Browsers keep them for a year, so a changed model needs a new name.
const MODEL_URL = new URL(window.matchMedia("(max-width: 760px)").matches ? "../models/drone-v2-phone.glb" : "../models/drone-v2.glb", import.meta.url).href;
// how the model is lit and finished: soft studio light (mostly from the surroundings,
// the direct lights turned down) on satin grey plastic, like a product photo
const LOOK = { light: 0.35, env: 1, color: 0.85, rough: 0.6, metal: 0.05 };
let droneModel = null;
function loadDroneModel() {
  // low priority: the page's own photos go first
  return fetch(MODEL_URL, { priority: "low" }).then((r) => {
    if (!r.ok) throw new Error("the model answered " + r.status);
    return r.arrayBuffer();
  }).then((file) => new GLTFLoader().parseAsync(file, "")).then(
    (g) => {
      // a satin plastic finish like the real drone: barely metallic, softly glossy
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        m.metalnessMap = null;
        m.metalness = LOOK.metal;
        m.roughness = LOOK.rough;
        m.envMapIntensity = LOOK.env;
        m.color.setScalar(LOOK.color);
        m.needsUpdate = true;
      });
      droneModel = g.scene;
    },
    (err) => { console.warn("Drone model unavailable, using the built in one:", err); }
  );
}

function buildDrone() {
  return droneModel ? buildModelDrone() : buildCodedDrone();
}

function buildModelDrone() {
  const M = {
    blade: new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.45, metalness: 0.1, transparent: true, opacity: 0.95 }),
    hub: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.4, metalness: 0.5 }),
    led: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    ledDim: new THREE.MeshBasicMaterial({ color: 0x8a8a8a }),
    glow: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...LIGHT, opacity: 0.8, toneMapped: false }),
    strobe: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...LIGHT, opacity: 0, toneMapped: false }),
    blur: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide }),
    tip: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    // the lamp faces light up white over the model's own lenses
    face: new THREE.MeshBasicMaterial({ color: 0xffffff, ...LIGHT, opacity: 0, toneMapped: false }),
    flare: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...LIGHT, opacity: 0, toneMapped: false })
  };
  const drone = new THREE.Group();
  const body = droneModel.clone();
  body.rotation.y = -Math.PI / 2;
  drone.add(body);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const add = (geo, mat, p, to = drone) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(p);
    to.add(m);
    return m;
  };

  // measure the body alone: it sets the size, the rotors reach out past it
  drone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(body);
  const width = box.max.x - box.min.x;
  const centre = box.getCenter(new THREE.Vector3());

  /* Rotors on top of the motors (where they sit on the model, turned to face +Z): the
     front pair a little lower than the back pair */
  const R = 0.66;
  const props = [];
  [
    [V(0.853, 0.001, 0.725), 1, true], [V(-0.853, 0.001, 0.725), -1, true],
    [V(0.707, -0.068, -0.875), -1, false], [V(-0.707, -0.068, -0.875), 1, false]
  ].forEach(([b, dir, front]) => {
    const prop = new THREE.Group();
    prop.position.set(b.x, b.y + 0.012, b.z);
    prop.add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.03, 20), M.hub));
    const blades = new THREE.Group();
    const k = R / 1.2;
    for (let n = 0; n < 2; n++) {
      const sh = new THREE.Shape();
      sh.moveTo(0.04, -0.018);
      sh.bezierCurveTo(0.3 * k, -0.07, 0.78 * k, -0.055, 1.2 * k, -0.008);
      sh.quadraticCurveTo(1.23 * k, 0.003, 1.2 * k, 0.011);
      sh.bezierCurveTo(0.78 * k, 0.028, 0.3 * k, 0.04, 0.04, 0.018);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.007, bevelEnabled: false, curveSegments: 16 });
      g.rotateX(-Math.PI / 2);
      const blade = new THREE.Mesh(g, M.blade);
      blade.rotation.x = 0.12 * dir;
      const pivot = new THREE.Group();
      pivot.add(blade);
      pivot.rotation.y = n * Math.PI;
      blades.add(pivot);
    }
    prop.add(blades);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.01, 64), M.blur);
    disc.rotation.x = -Math.PI / 2;
    prop.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.06, R + 0.01, 72), M.tip);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    prop.add(ring);
    drone.add(prop);
    props.push({ blades, dir });

    // navigation lights on the outer side of each motor: steady at the front, a double
    // flash at the back
    const out = V(b.x, 0, b.z).normalize();
    const at = V(b.x, b.y - 0.13, b.z).addScaledVector(out, 0.07);
    add(new THREE.SphereGeometry(0.018, 12, 8), front ? M.led : M.ledDim, at);
    const halo = new THREE.Sprite(front ? M.glow : M.strobe);
    halo.position.copy(at);
    halo.scale.setScalar(front ? 0.16 : 0.36);
    drone.add(halo);
  });

  /* The twin spotlights' faces, side by side on the nose. `head` marks the middle of
     them: the lamps are fixed, so the drone turns to point them. */
  const head = new THREE.Object3D();
  head.position.set(0, 0.322, 0.72);
  drone.add(head);
  const from = [], flares = [];
  [-1, 1].forEach((sx) => {
    const p = V(sx * 0.07, 0.322, 0.774);
    add(new THREE.CircleGeometry(0.05, 32), M.face, p);
    const f = new THREE.Object3D();
    f.position.set(p.x, p.y, p.z + 0.01);
    drone.add(f);
    from.push(f);
    const fl = new THREE.Sprite(M.flare);
    fl.position.set(p.x, p.y, p.z + 0.03);
    fl.scale.setScalar(0.34);
    fl.visible = false;
    drone.add(fl);
    flares.push(fl);
  });
  const lensMark = new THREE.Object3D();
  lensMark.position.set(0, -0.12, 0.95);
  drone.add(lensMark);

  // centre the body and scale it so it fills most of the drone's slot; the rotors and
  // their blur reach a little past it
  drone.position.sub(centre);
  const rig = new THREE.Group();
  const norm = new THREE.Group();
  const scale = 0.86 / width;
  norm.scale.setScalar(scale);
  norm.add(drone);
  rig.add(norm);

  const lamp = {
    head, from, flares,
    rest: head.quaternion.clone(), cur: head.quaternion.clone(), want: new THREE.Quaternion(),
    set(s) {
      M.face.opacity = 0.85 * s;
      M.flare.opacity = 0.9 * s;
      flares.forEach((f) => { f.visible = s > 0.002; });
    },
  };
  // how far the rotors reach from the middle, as a share of the drone's size
  const span = (0.853 + R) * scale;
  return { rig, props, materials: M, lensMark, lamp, span };
}

/* Point the lamps at a world position (k: 0 at rest .. 1 fully on target). With dt they
   swing there smoothly; without, they go straight there. */
const lampTmp = new THREE.Quaternion();
function aimLamp(lamp, target, k, dt) {
  const h = lamp.head;
  if (target && k > 0) {
    h.quaternion.copy(lamp.rest);
    h.lookAt(target);
    lampTmp.copy(h.quaternion);
    lamp.want.copy(lamp.rest).slerp(lampTmp, k);
  } else {
    lamp.want.copy(lamp.rest);
  }
  if (dt == null) lamp.cur.copy(lamp.want);
  else lamp.cur.slerp(lamp.want, 1 - Math.exp(-dt * 9));
  h.quaternion.copy(lamp.cur);
}

/* The spotlights are off while the page sits at the top, and switch on (over a quarter
   of a second) once the visitor starts to scroll. Back at the top they switch off. */
function lightSwitch(cur, dt) {
  const want = window.scrollY > 4 ? 1 : 0;
  if (reduceMotion) return want;
  return clamp(cur + (want ? dt : -dt) * 4, 0, 1);
}

/* How bright the lamps are: 0 off .. 1 full */
function lampGlow(lamp, s) {
  lamp.set(s);
}

/* A soft white dot, used for the navigation light glows */
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.22, "rgba(255,255,255,0.6)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
/* A wide, even pool of light with no edge to it, for where the spotlights land */
let poolTex = null;
function poolTexture() {
  if (poolTex) return poolTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (let i = 0; i <= 16; i++) {
    const r = i / 16, v = Math.exp(-4.2 * r * r) * (1 - r * r * r);
    grd.addColorStop(r, `rgba(255,255,255,${v.toFixed(4)})`);
  }
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  poolTex = new THREE.CanvasTexture(c);
  poolTex.colorSpace = THREE.SRGBColorSpace;
  return poolTex;
}

/* Rear lights flash twice every 1.6 s; front lights breathe slightly */
function updateLights(M, time) {
  const t = time % 1.6;
  const flash = reduceMotion ? 0 : (t < 0.07 || (t > 0.2 && t < 0.27)) ? 1 : 0;
  M.strobe.opacity = flash;
  M.ledDim.color.setHex(flash ? 0xffffff : 0x8a8a8a);
  M.glow.opacity = reduceMotion ? 0.7 : 0.62 + Math.sin(time * 2.2) * 0.12;
}

/* Radar rings shown around the drone in its top-down pose */
function buildRings() {
  const group = new THREE.Group();
  const rings = [];
  [0.62, 0.8, 1.0, 1.22].forEach((r, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(r - 0.0025, r, 160), mat);
    group.add(mesh);
    rings.push({ mesh, base: [0.22, 0.16, 0.11, 0.07][i] });
  });
  // (the dashed outer ring that used to turn round these was removed at the client's request)
  return { group, rings };
}

/* ---------------------------------------------------------------------------
   Survey terrain: a point cloud of rolling ground, like a photogrammetry scan,
   drifting toward the viewer as though the drone were flying over it. Points fade
   with distance and light up where the drone's scan beam touches the ground.
   ------------------------------------------------------------------------- */
function buildTerrain({ cols, rows, width, depth, px, glow = 1, oval = false }) {
  const n = cols * rows;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: px, sizeAttenuation: false, vertexColors: true, transparent: true,
    opacity: 0, depthWrite: false, toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  const dx = width / (cols - 1), dz = depth / rows;
  const height = (x, z) =>
    0.42 * Math.sin(x * 0.45 + z * 0.31) + 0.26 * Math.sin(x * 1.07 - z * 0.83 + 1.3) +
    0.12 * Math.sin((x + z) * 2.3) + 0.06 * Math.sin(x * 3.1 - z * 2.7);

  let travelNow = 0;
  const groundAt = (x, z) => height(x, z - travelNow);
  // travel: how far it has flown; (fx, fz): where the beam lands, in ground space; beam: 0..1
  function update(travel, fx, fz, beam) {
    travelNow = travel;
    let i = 0;
    for (let r = 0; r < rows; r++) {
      const z = -depth + ((r * dz + travel) % depth); // rows wrap round, so the ground never runs out
      const far = (z + depth) / depth;                 // 0 at the horizon, 1 nearest
      const near = clamp(-z / 1.6, 0, 1);              // and fade out again right at the front
      for (let c = 0; c < cols; c++) {
        const x = -width / 2 + c * dx;
        const y = height(x, z - travel);
        pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
        let side = 1 - Math.pow(Math.abs(x) / (width / 2), 4);
        if (oval) {
          // a soft oval patch of ground, for small canvases with hard edges
          const ex = x / (width / 2), ez = (z + depth / 2) / (depth / 2);
          side = clamp(1 - (ex * ex + ez * ez), 0, 1);
          side *= side;
        }
        const d2 = (x - fx) * (x - fx) + (z - fz) * (z - fz);
        const lit = beam * Math.exp(-d2 * 1.1);
        const b = Math.min(1, ((0.05 + 0.3 * far * far + (y + 0.8) * 0.05) * side * near) * glow + lit * 0.7 * near * (oval ? side : 1));
        col[i] = col[i + 1] = col[i + 2] = b;
        i += 3;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }
  return { group, points, mat, update, groundAt };
}

/* Light is drawn as white with matching transparency, never brighter than its own alpha. Adding light the usual way (AdditiveBlending) onto a see-through canvas
   leaves colours a browser can't show, which turned into hard edges and coloured specks
   on some screens. */
const LIGHT = { transparent: true, depthWrite: false, blending: THREE.NormalBlending };

/* The spotlight beams: soft sheets of light from the lamps to where they land. Each always
   faces the screen, is brightest along its middle and at the lamp, and has no outline: it
   fades out at both sides and melts away before its far end, like light in a little haze. */
function beamMaterial() {
  return new THREE.ShaderMaterial({
    ...LIGHT,
    premultipliedAlpha: true, // the shader below multiplies by its own alpha
    depthTest: true,
    side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 0 }, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uR0: { value: 0 }, uR1: { value: 1 } },
    vertexShader: `
      uniform vec3 uA;
      uniform vec3 uB;
      uniform float uR0;
      uniform float uR1;
      varying vec3 vAt; // across (times the width there), the width there, along
      void main() {
        vec3 a = (viewMatrix * vec4(uA, 1.0)).xyz;
        vec3 b = (viewMatrix * vec4(uB, 1.0)).xyz;
        vec2 d = b.xy - a.xy;
        float l = length(d);
        vec2 n = l > 1e-5 ? vec2(-d.y, d.x) / l : vec2(1.0, 0.0);
        float w = mix(uR0, uR1, position.y);
        vec3 p = mix(a, b, position.y);
        p.xy += n * position.x * w;
        vAt = vec3(position.x * w, w, position.y);
        gl_Position = projectionMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vAt;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float x = abs(vAt.x / max(vAt.y, 1e-5));
        float t = vAt.z;
        float across = exp(-3.6 * x * x) * (1.0 - smoothstep(0.55, 1.0, x));
        float along = smoothstep(0.0, 0.05, t) * mix(1.0, 0.34, pow(t, 0.7)) * (1.0 - smoothstep(0.62, 1.0, t));
        float a = across * along * uOpacity;
        a = clamp(a + (grain(gl_FragCoord.xy) - 0.5) * 0.006 * step(0.002, a), 0.0, 1.0);
        gl_FragColor = vec4(vec3(a), a);
      }`,
  });
}

/* A beam for each lamp, and a soft pool of light for where they land on the ground */
function buildBeam() {
  const sheet = new THREE.PlaneGeometry(2, 1, 1, 12).translate(0, 0.5, 0); // x: -1..1, y: 0 at the lamp .. 1
  const cones = [0, 1].map(() => {
    const cone = new THREE.Mesh(sheet, beamMaterial());
    cone.frustumCulled = false;
    cone.visible = false;
    return cone;
  });
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshBasicMaterial({ ...LIGHT, map: poolTexture(), color: 0xffffff, opacity: 0, side: THREE.DoubleSide, toneMapped: false })
  );
  ring.rotation.x = -Math.PI / 2;
  return { cones, ring };
}

const vA = new THREE.Vector3(), vB = new THREE.Vector3();
/* Stretch a beam from a (a lamp) to b (where it lands), about r wide either side there */
function placeCone(cone, a, b, r, opacity) {
  const u = cone.material.uniforms;
  u.uA.value.copy(a);
  u.uB.value.copy(b);
  u.uR0.value = r * 0.16;
  u.uR1.value = r * 1.5;
  u.uOpacity.value = Math.min(1, opacity);
  cone.visible = opacity > 0.001 && a.distanceToSquared(b) > 1e-8;
}
/* Both beams, one from each lamp, meeting on the one spot `to`, r wide where they land.
   flat: each lands level with its lamp, so the beam lies across the screen and its round
   end is seen side on. */
function placeBeams(beam, lamp, to, r, opacity, flat = false) {
  beam.cones.forEach((cone, i) => {
    lamp.from[i].getWorldPosition(vA);
    vB.copy(to);
    if (flat) vB.z = vA.z;
    placeCone(cone, vA, vB, r, opacity);
  });
}
const hideBeams = (beam) => beam.cones.forEach((c) => { c.visible = false; });

/* Header drones: the lamps shine down and out to one side onto the ground below.
   off: where they land, in ground units from the point under the lamps. Returns where
   they land, in ground space. */
function aimBeam(beam, terrain, lamp, radius, strength, time, off) {
  lamp.head.getWorldPosition(vA);
  vB.copy(vA);
  terrain.group.worldToLocal(vB);
  const fx = vB.x + off.x, fz = vB.z + off.z;
  vB.set(fx, terrain.groundAt(fx, fz) - 0.02, fz);
  beam.ring.position.copy(vB);
  beam.ring.scale.setScalar(radius * (1 + 0.04 * Math.sin(time * 3)));
  terrain.group.localToWorld(vB);
  const to = vB.clone();
  aimLamp(lamp, to, 1, null);
  placeBeams(beam, lamp, to, radius * 0.7, 0.28 * strength);
  beam.ring.material.opacity = (0.16 + 0.06 * Math.sin(time * 3)) * strength;
  beam.ring.visible = strength > 0.001;
  lampGlow(lamp, strength);
  return { fx, fz };
}

/* ---------------------------------------------------------------------------
   Renderer setup shared by both modes
   ------------------------------------------------------------------------- */
function makeRenderer(canvas, mobile) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

// A screen-sized canvas costs the graphics chip a lot at full sharpness. This watches
// how long frames take while it draws: if they run slow for a few seconds (under about
// 38 frames a second), it steps the canvas down a little, 2x to 1.5x to 1.25x, and never
// lower. Fast machines keep full sharpness. A steady 30 frames a second is a browser
// in battery saving, not a slow machine, and is left alone.
function makeGovernor(renderer) {
  const steps = [2, 1.75, 1.5, 1.25];
  const times = [];
  let prev = 0, rest = 0;
  return {
    tick(now) {
      const ms = now - prev;
      prev = now;
      if (ms > 250 || ms <= 0) { times.length = 0; return; } // a tab switch or a pause in drawing
      if (rest > 0) { rest--; return; }
      times.push(ms);
      if (times.length < 90) return;
      times.sort((a, b) => a - b);
      const p10 = times[9], mid = times[45], p90 = times[80];
      times.length = 0;
      const capped = p10 >= 30 && p90 <= 36;
      const pr = renderer.getPixelRatio();
      if (mid > 26 && !capped && pr > 1.25) {
        renderer.setPixelRatio(steps.find((v) => v < pr - 0.01) || 1.25);
        rest = 120;
      }
    },
  };
}

function makeScene(renderer) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(4, 7, 6);
  const rimL = new THREE.DirectionalLight(0xffffff, 3.2);
  rimL.position.set(-7, 3, -5);
  const rimR = new THREE.DirectionalLight(0xffffff, 2.6);
  rimR.position.set(7, 1, -6);
  const fill = new THREE.HemisphereLight(0xffffff, 0x111111, 0.45);
  // a light that slowly circles the drone, so highlights glide over the glossy shell
  const sweep = new THREE.DirectionalLight(0xffffff, 2.4);
  sweep.position.set(6, 5, 4);
  const under = new THREE.DirectionalLight(0xffffff, 0.9);
  under.position.set(0, -6, 3);
  scene.add(key, rimL, rimR, fill, sweep, under);
  // the drone from the 3D model is lit mostly by its surroundings, like a product photo
  if (droneModel) [key, rimL, rimR, fill, sweep, under].forEach((l) => { l.intensity *= LOOK.light; });
  scene.userData.sweep = sweep;
  return scene;
}

function animateScene(scene, time) {
  if (reduceMotion) return;
  const a = time * 0.4;
  scene.userData.sweep.position.set(Math.cos(a) * 8, 4 + Math.sin(a * 0.6) * 3, Math.sin(a) * 6 + 4);
}

const CAM_DIST = 10;
const FOV = 30;
function worldPerPixel(h) { return (2 * Math.tan((FOV * Math.PI) / 360) * CAM_DIST) / h; }
// how far the camera sits from the screen, in px, per px of canvas height
const EYE = 1 / (2 * Math.tan((FOV * Math.PI) / 360));

/* Handoff between the page drone and the route. The route sets the scroll range; the
   page drone writes where it is on screen every frame (src) and stops drawing itself
   once h > 0, while the flight draws the same drone travelling from there into
   flight. update() is shared by both loops and runs once
   per frame, so the two always agree on which one is drawing. */
const handoff = {
  src: { x: 0, y: 0, size: 1, q: new THREE.Quaternion(), lamp: new THREE.Quaternion(), rx: 0, ry: 0, eye: 1, ok: false },
  range: null, // set by the route: returns [start, end] scroll positions, or null
  r: null,
  h: 0,
  at: -1,
  headOpen: 1, // set by the route: how open the "Who we are" section still is
  update(now) {
    if (this.at === now) return this.h;
    const dt = this.at < 0 ? 0 : Math.min(0.05, (now - this.at) / 1000);
    this.at = now;
    this.r = this.range ? this.range() : null;
    const sy = window.scrollY;
    const target = this.r ? clamp((sy - this.r[0]) / (this.r[1] - this.r[0]), 0, 1) : 0;
    // after a jump (a link, the End key, a reload part-way down) go straight there
    // instead of flying across a page that has already moved on
    const far = this.r && (sy > this.r[1] + window.innerHeight || sy < this.r[0] - window.innerHeight);
    this.h = reduceMotion || dt === 0 || !this.r || far ? target : lerp(this.h, target, 1 - Math.exp(-dt * 7));
    if (Math.abs(this.h - target) < 0.002) this.h = target;
    return this.h;
  },
};

/* Pointer, shared */
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
window.addEventListener("pointermove", (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
}, { passive: true });

const qHero = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, -0.62, 0.04, "YXZ"));
// top-down: yaw first (nose toward the top of the screen, slightly angled), then pitch face-up to the camera
const qTop = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI - 0.42, 0, "XYZ"));
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

function spinProps(props, dt) {
  const speed = reduceMotion ? 6 : 34;
  props.forEach((p) => { p.blades.rotation.y += p.dir * speed * dt; });
}

/* ---------------------------------------------------------------------------
   Home mode: one fixed canvas, scroll choreography
   ------------------------------------------------------------------------- */
function initHome(root) {
  const heroAnchor = root.querySelector("[data-drone-hero]") || root;
  const whoAnchor = document.querySelector("[data-drone-anchor]");
  const whoHead = document.querySelector(".who-head");
  const cover = document.querySelector("[data-drone-cover]");

  const canvas = document.createElement("canvas");
  canvas.className = "drone-canvas-fixed";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);

  const mobile = window.matchMedia("(max-width: 760px)").matches;
  const renderer = makeRenderer(canvas, mobile);
  const governor = makeGovernor(renderer);
  let blank = false; // the canvas has been cleared and nothing on it is showing
  const scene = makeScene(renderer);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_DIST);

  const { rig, props, materials, lamp } = buildDrone();
  const radar = buildRings();
  scene.add(radar.group, rig);
  // its spotlight beams, shining out to the side (the dotted ground that used to be
  // under the hero was removed at the client's request)
  const beam = buildBeam();
  scene.add(...beam.cones);
  const beamTo = new THREE.Vector3();

  let vw = 0, vh = 0, wpp = 0;
  // how far right the heading's words reach, so the drone can fly round them
  let wordsR = 0;
  function measureHead() {
    wordsR = 0;
    if (!whoHead) return;
    const range = document.createRange();
    whoHead.querySelectorAll("h2, p").forEach((el) => {
      range.selectNodeContents(el);
      for (const r of range.getClientRects()) wordsR = Math.max(wordsR, r.right);
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureHead);
  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    measureHead();
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    wpp = worldPerPixel(vh);
  }
  resize();
  window.addEventListener("resize", resize);

  const state = { x: 0, y: 0, size: 0, t: 0, dim: 0, ready: false };
  let lightOn = 0; // the spotlights, off until the visitor scrolls
  let start = performance.now();
  let last = start;

  function target() {
    const h = heroAnchor.getBoundingClientRect();
    const hx = h.left + h.width / 2;
    const hy = h.top + h.height / 2;
    const hs = Math.min(h.width, h.height * 1.75, vh * 0.52) * (vw < 640 ? 0.8 : 0.95); // leave room for the props on phones

    if (!whoAnchor) return { x: hx, y: hy, size: hs, t: 0 };

    const w = whoAnchor.getBoundingClientRect();
    const wx = w.left + w.width / 2;
    const wy = w.top + w.height / 2;
    const ws = Math.min(w.width, w.height) * 0.62;

    // The flight happens in screen space: the drone holds its hero spot while the
    // headline scrolls past, swoops out to the side, then lands in the anchor just as
    // the anchor reaches the middle of the screen. After that it scrolls with the anchor.
    const sy = window.scrollY;
    const endScroll = Math.max(1, wy + sy - vh / 2); // scroll position where the anchor is centred
    if (sy >= endScroll) return { x: wx, y: wy, size: ws, t: 1 };
    const t = ease(clamp(sy / endScroll, 0, 1));
    const startY = hy + sy;               // hero centre as it was at the top of the page
    const endY = wy + sy - endScroll;     // where the anchor will be once it is centred
    const swoop = Math.sin(Math.PI * t) * Math.min(vw * 0.2, 300);
    const to = { x: lerp(hx, wx, t) + swoop, y: lerp(startY, endY, t), size: lerp(hs, ws, t), t, dim: 0 };
    // As the "Who we are" heading goes past, it flies round the right of the words. Where
    // the screen is too narrow for that, it dims so the words over it stay easy to read.
    if (whoHead && wordsR) {
      const r = whoHead.getBoundingClientRect();
      const half = to.size * 0.42;
      const below = r.top - (to.y + half), above = to.y - half - r.bottom;
      const pass = (1 - smooth(0, vh * 0.42, below)) * (1 - smooth(-half * 0.5, Math.min(vh * 0.14, 130), above));
      const gap = vw - wordsR;
      if (gap > 230) {
        const fit = Math.min(to.size, gap * 0.92);
        to.size = lerp(to.size, fit, pass);
        to.x = lerp(to.x, wordsR + gap / 2, pass);
      } else to.dim = pass * 0.72;
    }
    return to;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = (now - start) / 1000;

    const coverTop = cover ? cover.getBoundingClientRect().top : Infinity;
    const active = coverTop > 0 && !document.hidden;
    canvas.style.visibility = active ? "visible" : "hidden";

    if (active) {
      const tg = target();
      const k = state.ready ? 0.22 : 1;
      state.x = lerp(state.x, tg.x, k);
      state.y = lerp(state.y, tg.y, k);
      state.size = lerp(state.size, tg.size, k);
      state.t = lerp(state.t, tg.t, k);
      state.dim = state.ready ? lerp(state.dim, tg.dim || 0, k) : tg.dim || 0;
      state.ready = true;
      canvas.style.opacity = state.dim > 0.01 ? (1 - state.dim).toFixed(3) : "";

      pointer.sx = lerp(pointer.sx, pointer.x, 0.06);
      pointer.sy = lerp(pointer.sy, pointer.y, 0.06);

      const intro = reduceMotion ? 1 : easeOut(clamp((time - 0.15) / 1.8, 0, 1));
      const bob = reduceMotion ? 0 : Math.sin(time * 1.6) * 7 * (1 - state.t * 0.6);
      const introDrop = (1 - intro) * -vh * 0.55;

      rig.position.set(
        (state.x - vw / 2) * wpp,
        -(state.y + bob + introDrop - vh / 2) * wpp,
        0
      );
      rig.scale.setScalar(state.size * wpp * (0.85 + intro * 0.15));

      tmpQ.copy(qHero).slerp(qTop, state.t);
      const tilt = 1 - state.t * 0.5;
      tmpE.set(pointer.sy * 0.16 * tilt + (reduceMotion ? 0 : Math.sin(time * 1.1) * 0.02), pointer.sx * 0.34 * tilt + (reduceMotion ? 0 : Math.sin(time * 0.45) * 0.22 * state.t), -pointer.sx * 0.08 * tilt);
      rig.quaternion.copy(tmpQ).multiply(new THREE.Quaternion().setFromEuler(tmpE));
      if (!reduceMotion) rig.rotateY((1 - intro) * 0.9);

      // tell the route where the drone is; once it has taken over, draw the rings only
      const hs = handoff.src;
      hs.x = state.x;
      hs.y = state.y + bob + introDrop;
      hs.size = state.size * (0.85 + intro * 0.15);
      hs.q.copy(rig.quaternion);
      hs.rx = vw / 2;
      hs.ry = vh / 2;
      hs.eye = vh * EYE;
      hs.lamp.copy(lamp.head.quaternion);
      hs.ok = true;
      rig.visible = handoff.update(now) <= 0;

      // The spotlights: off until the visitor scrolls, then they shine out to the side
      // and a little down, slowly sweeping like searchlights. They go out as the drone
      // settles over "Who we are".
      const hr = root.getBoundingClientRect();
      lightOn = lightSwitch(lightOn, dt);
      const lit = intro * lightOn * (1 - smooth(0.25, 0.5, state.t)) * (hr.bottom > 0 ? 1 : 0);
      const strength = rig.visible ? lit * smooth(0.4, 1, intro) : 0;
      if (strength > 0.001) {
        rig.updateMatrixWorld(true);
        lamp.head.getWorldPosition(vA);
        const s = rig.scale.x;
        const sweep = reduceMotion ? 0 : Math.sin(time * 0.33) * 0.22;
        const reachW = vw * (vw < 640 ? 0.55 : 0.62) * wpp;
        beamTo.set(-Math.cos(sweep) * reachW, -reachW * (0.3 + 0.08 * Math.sin(time * 0.21)), Math.sin(sweep) * reachW * 0.6 + s * 0.4).add(vA);
        aimLamp(lamp, beamTo, smooth(0, 0.6, lit), dt);
        rig.updateMatrixWorld(true);
        placeBeams(beam, lamp, beamTo, s * 0.28, 0.26 * strength);
        lampGlow(lamp, strength);
      } else {
        hideBeams(beam);
        aimLamp(lamp, null, 0, dt);
        lampGlow(lamp, 0);
      }

      // radar rings fade in as the drone settles into its top-down pose
      const ringsOn = smooth(0.55, 1, state.t) * handoff.headOpen;
      radar.group.position.copy(rig.position);
      radar.group.scale.setScalar(state.size * wpp * 1.05);
      radar.rings.forEach((r, i) => {
        const pulse = reduceMotion ? 1 : 0.75 + 0.25 * Math.sin(time * 2 - i * 0.6);
        r.mesh.material.opacity = r.base * ringsOn * pulse;
      });
      radar.group.visible = ringsOn > 0.001;

      spinProps(props, dt);
      updateLights(materials, time);
      animateScene(scene, time);
      // once the flight drone has taken over and the rings have faded, the canvas is
      // empty: clear it once, then skip drawing until something is back on it
      const showing = rig.visible || radar.group.visible || beam.cones[0].visible;
      if (showing || !blank) {
        renderer.render(scene, camera);
        if (showing) governor.tick(now);
        blank = !showing;
      }
    }
    requestAnimationFrame(frame);
  }
  // compile the drone's shaders in the background where the browser allows it, then
  // start, so the page stays responsive while the graphics driver works
  const go = () => { start = last = performance.now(); requestAnimationFrame(frame); };
  renderer.compileAsync(scene, camera).then(go, go);
}

/* ---------------------------------------------------------------------------
   Inline mode: a contained canvas in an inner-page header
   ------------------------------------------------------------------------- */
function initInline(stage, i) {
  const lead = i === 0;
  const canvas = document.createElement("canvas");
  canvas.className = "drone-canvas";
  canvas.setAttribute("aria-hidden", "true");
  stage.appendChild(canvas);

  const mobile = window.matchMedia("(max-width: 760px)").matches;
  const renderer = makeRenderer(canvas, mobile);
  const scene = makeScene(renderer);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_DIST);
  const { rig, props, materials, lamp, span } = buildDrone();
  scene.add(rig);
  const terrain = buildTerrain({
    cols: mobile ? 70 : 100, rows: mobile ? 34 : 46, width: 9, depth: 9,
    px: 1.25 * renderer.getPixelRatio(), glow: 1.6, oval: true,
  });
  const beam = buildBeam(0.4);
  terrain.group.add(beam.ring);
  scene.add(terrain.group, ...beam.cones);

  let w = 0, h = 0, wpp = 0;
  function resize() {
    const r = stage.getBoundingClientRect();
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wpp = worldPerPixel(h);
  }
  resize();
  new ResizeObserver(resize).observe(stage);

  let visible = true;
  new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; }).observe(stage);

  let lightOn = 0; // the spotlights, off until the visitor scrolls
  let start = performance.now();
  let last = start;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = (now - start) / 1000;
    if (!document.hidden) {
      pointer.sx = lerp(pointer.sx, pointer.x, 0.06);
      pointer.sy = lerp(pointer.sy, pointer.y, 0.06);
      const intro = reduceMotion ? 1 : easeOut(clamp((time - 0.1) / 1.6, 0, 1));
      const size = Math.min(w, h * 1.6) * 0.8 * Math.min(1, 0.5 / span);
      const bob = reduceMotion ? 0 : Math.sin(time * 1.6) * 6;
      const up = h * 0.07; // sits a little high, leaving room for the ground below
      rig.position.set(0, -(bob - up + (1 - intro) * -h * 0.6) * wpp, 0);
      rig.scale.setScalar(size * wpp);
      const scrollTurn = clamp(window.scrollY / 900, 0, 1) * 0.7;
      tmpE.set(
        pointer.sy * 0.15 + (reduceMotion ? 0 : Math.sin(time * 1.1) * 0.02),
        pointer.sx * 0.35 + scrollTurn + (reduceMotion ? 0 : Math.sin(time * 0.35) * 0.18) + (1 - intro) * 0.9,
        -pointer.sx * 0.08
      );
      rig.quaternion.copy(qHero).multiply(new THREE.Quaternion().setFromEuler(tmpE));

      // the header drone is the one that flies onto the route: say where it is on screen
      if (lead) {
        const r = stage.getBoundingClientRect();
        const hs = handoff.src;
        hs.x = r.left + w / 2;
        hs.y = r.top + h / 2 + bob - up - (1 - intro) * h * 0.6;
        hs.size = size;
        hs.q.copy(rig.quaternion);
        hs.rx = r.left + w / 2;
        hs.ry = r.top + h / 2;
        hs.eye = h * EYE;
        hs.lamp.copy(lamp.head.quaternion);
        hs.ok = true;
        rig.visible = handoff.update(now) <= 0;
      }

      if (visible) {
        // the ground below the header drone, and the beam scanning it
        terrain.group.position.set(-pointer.sx * 0.12, -(h * 0.47) * wpp, 0);
        terrain.group.rotation.set(0.1 + pointer.sy * 0.015, pointer.sx * 0.05, 0);
        terrain.group.scale.set(1, 0.4, 1);
        terrain.mat.opacity = intro;
        rig.updateMatrixWorld(true);
        terrain.group.updateMatrixWorld(true);
        // the spotlights: off until the visitor scrolls, then they shine down and out to
        // one side, lighting up the ground there
        lightOn = lightSwitch(lightOn, dt);
        const strength = rig.visible ? smooth(0.4, 1, intro) * lightOn : 0;
        const s = rig.scale.x;
        const hit = aimBeam(beam, terrain, lamp, s * 0.3, strength, time, { x: -s * 0.7, z: s * 0.45 });
        terrain.update(reduceMotion ? 0 : time * 0.6, hit.fx, hit.fz, strength);
        spinProps(props, dt);
        updateLights(materials, time);
        animateScene(scene, time);
        renderer.render(scene, camera);
      }
    }
    requestAnimationFrame(frame);
  }
  // compile the drone's shaders in the background where the browser allows it, then
  // start, so the page stays responsive while the graphics driver works
  const go = () => { start = last = performance.now(); requestAnimationFrame(frame); };
  renderer.compileAsync(scene, camera).then(go, go);
}

/* ---------------------------------------------------------------------------
   Flight: the drone leaves the page drone's spot and flies down the page with the
   sections, weaving gently from one side to the other, until it lands on the logo
   in the footer. No line is drawn: only the drone, with a soft shadow on the page
   below it. At each boundary the light on the section above dies, and the drone's
   spotlights light up the whole of the next section at once, so one section shows at
   a time.
   ------------------------------------------------------------------------- */
const VIEW_TILT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.66);
const TILT_SIN = Math.sin(0.66);
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
const angleDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const f1 = (v) => v.toFixed(1);
// eases in and out with no jolt at either end
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

function initFlight() {
  // the drone it takes over from: the home drone in the radar rings, or the header drone
  const home = document.querySelector('[data-drone="home"]');
  const anchor = home && document.querySelector("[data-drone-anchor]");
  const inline = document.querySelector('[data-drone="inline"]');
  const main = document.querySelector("main");
  const head = home ? document.querySelector(".who") : document.querySelector(".page-head");
  const cover = home ? document.querySelector("[data-drone-cover]") : inline;
  if (!main || !head || !cover || (home && !anchor)) return;
  const footer = document.querySelector(".site-footer");
  const logo = footer && footer.querySelector(".footer-logo");
  // the drone hub (home services): the drone settles over its middle and, once its
  // spotlight is switched on, shines it where creative.js says (window.cdiHubAim)
  const hubCore = document.querySelector("[data-hub-core]");
  const hubStage = hubCore && hubCore.closest(".hub-stage");
  const hubL = { hit: { x: 0, y: 0 }, aim: 0, beam: 0, ou: 0.3, r: 0 };
  // sections it flies under the words of (data-drone-behind="text"): their background
  // moves into a layer of its own, so it can be lit up with the rest but stay under it
  document.querySelectorAll('[data-drone-behind="text"]').forEach((el) => {
    if (el.querySelector(":scope > .drone-bg")) return;
    const bg = document.createElement("div");
    bg.className = "drone-bg";
    bg.setAttribute("aria-hidden", "true");
    el.prepend(bg);
  });

  // soft light around the drone ("screen": shows on dark sections) and its shadow on
  // the page below ("multiply": shows on light sections)
  const halo = document.createElement("div");
  halo.className = "flight-glow";
  halo.setAttribute("aria-hidden", "true");
  const shadow = document.createElement("div");
  shadow.className = "flight-shadow";
  shadow.setAttribute("aria-hidden", "true");
  // the drone is drawn in one screen-sized canvas, so it can fly anywhere on screen
  const canvas = document.createElement("canvas");
  canvas.className = "flight-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(shadow, halo, canvas);

  const renderer = makeRenderer(canvas, window.matchMedia("(max-width: 760px)").matches);
  const governor = makeGovernor(renderer);
  const scene = makeScene(renderer);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_DIST);
  const { rig, props, materials, lamp, span } = buildDrone();
  scene.add(rig);
  // its two spotlight beams, and the pool of light where they meet on the page
  const beam = buildBeam();
  const pool = new THREE.Sprite(new THREE.SpriteMaterial({ ...LIGHT, map: poolTexture(), color: 0xffffff, opacity: 0, depthTest: false, toneMapped: false }));
  pool.visible = false;
  scene.add(...beam.cones, pool);
  const hitW = new THREE.Vector3();

  // Where a boundary is on the screen (share of its height, from the top) while the block
  // below it lights up, and while the one above it fades (see build)
  const OPEN = [0.97, 0.62], CLOSE = [0.17, 0.02];

  let vw = 0, vh = 0, size = 60, spot = 60, route = null, dirty = true;

  // Point the camera as if its canvas were centred on (rx, ry) and sat eye px from the
  // screen. That way the drone looks exactly as it did in the canvas it came from.
  function view(rx, ry, eye) {
    const Wf = 2 * Math.max(rx, vw - rx, 1);
    const Hf = 2 * Math.max(ry, vh - ry, 1);
    camera.fov = (2 * Math.atan(Hf / (2 * eye)) * 180) / Math.PI;
    camera.aspect = Wf / Hf;
    camera.setViewOffset(Wf, Hf, Wf / 2 - rx, Hf / 2 - ry, vw, vh);
    return CAM_DIST / eye; // world units per px where the drone is
  }

  // The blocks it flies past: every section after the header, with the services list
  // split into its separate services. Sticky bars and dialogs are left out.
  function findStops() {
    const list = [];
    let after = false;
    for (const el of main.children) {
      if (el === head) { after = true; continue; }
      if (!after || el.tagName === "DIALOG") continue;
      const cs = getComputedStyle(el);
      if (cs.position === "sticky" || cs.position === "fixed" || cs.display === "none" || el.offsetHeight < 60) continue;
      const parts = el.querySelectorAll(":scope > .wrap > .svc-detail");
      if (parts.length > 1) {
        // each block lights up on its own, so it carries the section's background itself
        el.classList.add("route-split");
        parts.forEach((p) => list.push(p));
      } else list.push(el);
    }
    return list;
  }

  const docRect = (el, sy) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top + sy, width: r.width, height: r.height, bottom: r.bottom + sy };
  };

  function build() {
    vh = window.innerHeight;
    vw = window.innerWidth;
    renderer.setSize(vw, vh, false);
    const sy = window.scrollY;
    const stops = findStops();
    if (!stops.length) { route = null; return; }

    // the two sides it keeps to, in the margins either side of the page content
    const wrapEl = main.querySelector(".wrap");
    let contentL = 24;
    if (wrapEl) contentL = wrapEl.getBoundingClientRect().left + (parseFloat(getComputedStyle(wrapEl).paddingLeft) || 0);
    const small = vw < 761;
    size = small ? 72 : clamp(vw * 0.13, 150, 240);
    spot = small ? 46 : clamp(size * 0.5, 70, 120); // the pool of light where its beam lands
    const m = Math.max(size * (span + 0.08), small ? 0 : Math.min(contentL * 0.5, 70)); // keeps the propellers on screen
    const W = document.documentElement.clientWidth;
    const side = (i) => (i % 2 === 0 ? W - m : m); // first section on the right, then alternating

    // where it starts (the page drone) and ends (the logo in the footer)
    let S;
    if (home) {
      const r = anchor.getBoundingClientRect();
      S = { x: r.left + r.width / 2, y: r.top + sy + r.height / 2 };
    } else {
      const r = inline.getBoundingClientRect();
      S = { x: r.left + r.width / 2, y: r.top + sy + r.height * 0.43 };
    }
    let F;
    if (logo) {
      const r = logo.getBoundingClientRect();
      F = { x: r.left + r.width / 2, y: r.top + sy + r.height * 0.3, w: r.width };
    } else {
      F = { x: W / 2, y: (footer ? footer.getBoundingClientRect().top + sy : document.documentElement.scrollHeight - 300) + 120, w: 160 };
    }

    const rects = stops.map((el) => docRect(el, sy));
    // Crossings: stretches of the page over which it drifts from one side to the other.
    // They are long (up to most of a screen) and ease in and out, so it never darts.
    // Transitions: the shorter stretch around each boundary where the section above
    // closes and the one below opens.
    const cross = [];
    const trans = [];
    const reach = (h) => clamp(Math.min(vh * 0.24, h * 0.38), 30, 240);
    const glide = (h) => Math.min(vh * 0.45, h * 0.5);
    // where its light lands on a block: across the middle, a little way down from its top
    const hitOn = (r) => ({ x: r.left + r.width / 2, y: r.top + clamp(r.height * 0.3, 40, vh * 0.2) });
    let prev = S.y;

    // from the page drone out to the first side
    const y1 = Math.max(rects[0].top + glide(rects[0].height), S.y + vh * 0.5);
    cross.push({ y0: S.y, y1, x0: S.x, x1: side(0) });
    trans.push({ ya: S.y, yb: Math.max(rects[0].top + reach(rects[0].height), S.y + 160), edge: rects[0].top, fx: S.x, tx: side(0), hit: hitOn(rects[0]) });
    prev = y1;
    // at every boundary: it crosses to the other side while the block above is still
    // showing, the block above goes dark, it turns its light on the next block, and that
    // block lights up from where the light lands
    for (let i = 0; i < stops.length - 1; i++) {
      const a = rects[i], b = rects[i + 1];
      const yb = (a.bottom + b.top) / 2;
      const D = Math.min(reach(a.height), reach(b.height));
      const t0 = Math.max(yb - D, trans[trans.length - 1].yb);
      const t1 = Math.max(yb + D, t0 + 60);
      const arrive = yb - vh * 0.42; // in place as the next block comes onto the screen
      const c0 = Math.max(arrive - clamp(a.height * 0.6, vh * 0.35, vh * 0.7), prev);
      const c1 = Math.max(arrive, c0 + vh * 0.3);
      cross.push({ y0: c0, y1: c1, x0: side(i), x1: side(i + 1) });
      trans.push({ ya: t0, yb: t1, edge: yb, fx: side(i), tx: side(i + 1), hit: hitOn(b) });
      prev = c1;
    }
    // and from the last section down onto the logo
    const last = rects[rects.length - 1];
    const l0 = Math.max(last.bottom - glide(last.height), prev);
    const end = { x: F.x, y: Math.max(F.y, l0 + vh * 0.4) };
    cross.push({ y0: l0, y1: end.y, x0: side(stops.length - 1), x1: F.x });
    const t0 = Math.max(last.bottom - reach(last.height), trans[trans.length - 1].yb);
    const fr = footer ? docRect(footer, sy) : null;
    trans.push({ ya: t0, yb: Math.max(end.y, t0 + 120), edge: fr ? fr.top : last.bottom, fx: side(stops.length - 1), tx: F.x, last: true, hit: fr ? hitOn(fr) : null });

    // Where on the screen (0 at the top, 1 at the bottom) each boundary has to be for the
    // block below it to light up and the one above it to go. The one above keeps every word
    // readable until only its last strip is left; the one below is fully lit by the time its
    // top is well up the screen. Near the end of the page, where a boundary can't be scrolled
    // that far, the block below is lit a little sooner instead of staying part dark.
    const most = Math.max(0, document.documentElement.scrollHeight - vh);
    trans.forEach((T) => {
      const highest = (T.edge - most) / vh; // as far up the screen as this boundary ever gets
      T.o1 = clamp(highest + 0.05, OPEN[1], 0.94);
      T.o0 = Math.max(OPEN[0], T.o1 + 0.12);
    });

    halo.style.width = halo.style.height = Math.round(size * 2) + "px";

    // what opens and closes at each boundary: the section above closes, the one below opens
    const els = [head, ...stops, footer].filter(Boolean);
    const parts = els.map((el, i) => {
      const rect = docRect(el, sy);
      // a section marked data-drone-behind is masked layer by layer instead, so its
      // content can sit above the drone while its background stays below
      const layers = el.hasAttribute("data-drone-behind") ? Array.from(el.children) : [el];
      return {
        el,
        rect,
        open: i === 0 ? null : trans[i - 1] || null,
        close: trans[i] || null,
        clip: null,
        layers,
        // where each layer sits in the section, to line the mask up on it
        offs: layers.map((l) => {
          if (l === el) return [0, 0];
          const r = docRect(l, sy);
          return [r.left - rect.left, r.top - rect.top];
        }),
      };
    });
    // where there's no margin for it to show in, it fades out while it's behind a section
    // (not where only its words sit above it: it shows between them)
    const behind = vw < 1240 ? parts.find((P) => P.layers[0] !== P.el && P.el.getAttribute("data-drone-behind") !== "text" && P.open && P.close) : null;
    route = { S, F, end, cross, trans, parts, behind };
    stops.forEach((el) => ro.observe(el));
  }

  // rebuild when anything changes size: fonts, images, the gallery, an open FAQ answer
  const ro = new ResizeObserver(() => { dirty = true; });
  ro.observe(document.body);
  window.addEventListener("resize", () => { dirty = true; });

  // Across the screen at a given height on the page: holding a side between crossings.
  // lift (0..1) is how far into a crossing it is; it rises toward you mid-crossing.
  function at(Y) {
    const c = route.cross;
    let x = c[0].x0, lift = 0;
    for (let i = 0; i < c.length; i++) {
      const k = c[i];
      if (Y < k.y0) break;
      if (Y <= k.y1) {
        const u = (Y - k.y0) / Math.max(1, k.y1 - k.y0);
        x = lerp(k.x0, k.x1, smoother(u));
        lift = Math.sin(Math.PI * u);
        return { x, lift };
      }
      x = k.x1;
    }
    return { x, lift };
  }

  // it keeps to the middle of the screen, easing there from where it took off
  function targetY(sy, range) {
    const s0 = range[0];
    const v0 = route.S.y - s0, vt = vh * 0.5;
    const A = Math.max(vh * 0.8, 2 * Math.abs(v0 - vt));
    return clamp(sy + lerp(v0, vt, smooth(s0, s0 + A, sy)), route.S.y, route.end.y);
  }

  // Light the sections up and put them out, by where each boundary is on the screen (see
  // build). As the next block comes up, the drone turns its spotlight on it and it lights
  // up in a soft circle that starts as the pool of light where the beam lands and spreads
  // until the block is all there. The block above stays as it is the whole time, and only
  // fades, gently, once nothing but its last strip is left at the top of the screen.
  const easeIO = (t) => t * t * (3 - 2 * t);
  function phases(Y, top) {
    route.trans.forEach((T) => {
      T.u = easeIO(clamp((Y - T.ya) / Math.max(1, T.yb - T.ya), 0, 1));
      const f = (T.edge - top) / vh;                    // the boundary's place on the screen
      const u = clamp((T.o0 - f) / (T.o0 - T.o1), 0, 1);
      T.ou = u;                                         // the next block lights up
      T.cu = easeIO(clamp((CLOSE[0] - f) / (CLOSE[0] - CLOSE[1]), 0, 1)); // the block above fades
      T.aim = smooth(T.o0 + 0.16, T.o0 - 0.02, f) * (1 - smooth(0.88, 1, u)); // the lamp turns to the next block
      T.beam = smooth(T.o0 + 0.05, T.o0 - 0.06, f) * (1 - smooth(0.6, 0.96, u)); // the light is on
    });
  }
  // a circle of the section, soft at the edge like the edge of a pool of light
  const soft = (R, x, y) => {
    const F = clamp(R * 0.35, 10, 150);
    return `radial-gradient(circle ${f1(R)}px at ${f1(x)}px ${f1(y)}px, #000 ${f1(Math.max(0, R - F))}px, transparent ${f1(R)}px)`;
  };
  function paint(P, look) {
    const key = look ? look.join(" ") : "";
    if (key === P.clip) return;
    P.clip = key;
    P.layers.forEach((l, i) => {
      let mask = "", clip = "", see = "";
      if (look && look[0] === 0) clip = "circle(0px at 0px 0px)";
      else if (look && look[0] === "fade") see = String(look[1]);
      else if (look) mask = soft(look[0], look[1] - P.offs[i][0], look[2] - P.offs[i][1]);
      l.style.opacity = see;
      l.style.clipPath = clip;
      l.style.maskImage = mask;
      l.style.webkitMaskImage = mask;
    });
  }
  function clipParts(Y, top, off) {
    const focused = document.activeElement;
    const keyFocus = focused && focused !== document.body && focused.matches(":focus-visible");
    phases(Y, top);
    route.parts.forEach((P) => {
      const o = P.open ? P.open.ou : 1;
      const c = P.close ? P.close.cu : 0;
      const w = P.rect.width, h = P.rect.height;
      let look = null; // null: all showing; [0]: hidden; [radius, x, y]: a circle of it
      if (off || (keyFocus && P.el.contains(focused))) {
        look = null;
      } else if (o <= 0 || c >= 1) {
        look = [0];
      } else if (o < 1) {
        const H = P.open.hit;
        const hx = H ? H.x - P.rect.left : P.open.fx - P.rect.left;
        const hy = H ? H.y - P.rect.top : 0;
        const far = Math.hypot(Math.max(hx, w - hx), Math.max(Math.min(hy, vh), Math.min(h - hy, vh * 1.1))) * 1.06;
        const R = o < 0.22 ? spot * easeOut(o / 0.22) : lerp(spot, far, easeIO((o - 0.22) / 0.78));
        look = [Math.round(R), Math.round(hx), Math.round(hy)];
      } else if (c > 0) {
        look = ["fade", Math.round((1 - c) * 50) / 50];
      }
      paint(P, look);
    });
    // the radar rings round the home drone go with the "Who we are" section
    handoff.headOpen = route.parts[0].close ? 1 - route.parts[0].close.cu : 1;
  }
  function unclip() {
    if (!route) return;
    route.parts.forEach((P) => paint(P, null));
    handoff.headOpen = 1;
  }

  // The scroll range of the handoff. Home: from just after the drone settles in the
  // radar rings until a little before the brand message reaches the top. Other pages:
  // from the first bit of scrolling until the header has mostly gone.
  handoff.range = () => {
    if (!route) return null;
    const sy = window.scrollY;
    let a, b;
    if (home) {
      const coverTop = cover.getBoundingClientRect().top + sy;
      const ar = anchor.getBoundingClientRect();
      a = ar.top + sy + ar.height / 2 - vh / 2 + 60;
      b = Math.min(coverTop - vh * 0.35, a + 480);
    } else {
      a = 20;
      b = cover.getBoundingClientRect().bottom + sy - 150;
    }
    b = Math.max(b, a + 240);
    // too little page left to fly down: keep the page drone where it is
    if (document.documentElement.scrollHeight - vh - b < 240) return null;
    return [a, b];
  };

  // Making room for the reader: once the page stops moving, it looks for the nearest spot
  // on screen that is clear of words, buttons and pictures and glides over to it, flying
  // a little higher (smaller) if it has to. As the page moves on it eases back to its route.
  const room = { x: 0, y: 0, s: 1, vx: 0, vy: 0, tx: 0, ty: 0, ts: 1, sy: 0, next: 0, still: 0, was: 0 };
  const inView = (r) => r.width > 2 && r.height > 2 && r.bottom > 60 && r.top < vh && r.right > 0 && r.left < vw;
  function busySpots() {
    const out = [];
    const range = document.createRange();
    [...main.children, footer].forEach((sec) => {
      if (!sec || !inView(sec.getBoundingClientRect())) return;
      const words = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
      for (let n = words.nextNode(); n; n = words.nextNode()) {
        if (!n.nodeValue.trim() || !inView(n.parentElement.getBoundingClientRect())) continue;
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (inView(r)) out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, w: 1 });
      }
      sec.querySelectorAll("a.btn, button, input, select, textarea, img, svg, .step-art").forEach((el) => {
        const r = el.getBoundingClientRect();
        // a step's number sits just under its picture and isn't text on the page
        const under = el.classList.contains("step-art") ? 60 : 0;
        if (inView(r) && r.width < vw * 0.9) out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom + under, w: el.tagName === "IMG" ? 0.25 : 0.8 });
      });
    });
    return out;
  }
  function findRoom(bx, by) {
    const busy = busySpots();
    const W = document.documentElement.clientWidth;
    const nowX = bx + room.x, nowY = by + room.y;
    let best = null;
    for (const s of [1, 0.8, 0.62]) {
      const hw = size * span * s, hh = hw * 0.74; // half its width and height on screen
      const x0 = hw * 0.92, x1 = W - hw * 0.92, y0 = 84 + hh * 0.8, y1 = vh - hh;
      const cols = Math.max(2, Math.round((x1 - x0) / 60)), rows = Math.max(2, Math.round((y1 - y0) / 36));
      for (let i = -1; i <= cols * (rows + 1) + rows; i++) {
        // the first try is where it already is, so it stays put when that will do
        const x = i < 0 ? clamp(nowX, x0, x1) : lerp(x0, x1, (i % (cols + 1)) / cols);
        const y = i < 0 ? clamp(nowY, y0, y1) : lerp(y0, y1, Math.floor(i / (cols + 1)) / rows);
        let over = 0;
        for (const r of busy) {
          const w = Math.min(x + hw, r.r) - Math.max(x - hw, r.l), h = Math.min(y + hh, r.b) - Math.max(y - hh, r.t);
          if (w > 0 && h > 0) over += w * h * r.w;
        }
        const cost = (over / (4 * hw * hh)) * 14 + (Math.hypot(x - nowX, y - nowY) / vw) * 0.7 + (Math.hypot(x - bx, y - by) / vw) * 0.3 + (1 - s) * 0.9;
        if (!best || cost < best.cost) best = { cost, x, y, s };
      }
    }
    room.tx = best.x - bx;
    room.ty = best.y - by;
    room.ts = best.s;
  }
  function makeRoom(now, dt, bx, by, free) {
    const sy = window.scrollY;
    if (Math.abs(sy - room.was) > 0.5) { room.was = sy; room.still = now; }
    if (free && now - room.still > 170 && Math.abs(st.vY) < 60 && now > room.next) {
      room.next = now + 900; // looks again now and then: an answer may have opened
      room.sy = sy;
      findRoom(bx, by);
    }
    const keep = free ? 1 - smooth(vh * 0.05, vh * 0.55, Math.abs(sy - room.sy)) : 0;
    const gx = room.tx * keep, gy = room.ty * keep, gs = lerp(1, room.ts, keep);
    if (reduceMotion) { room.x = gx; room.y = gy; room.s = gs; return; }
    const w = 2.8;
    room.vx += (w * w * (gx - room.x) - 2 * w * room.vx) * dt;
    room.vy += (w * w * (gy - room.y) - 2 * w * room.vy) * dt;
    room.x += room.vx * dt;
    room.y += room.vy * dt;
    room.s = lerp(room.s, gs, 1 - Math.exp(-dt * 2.4));
  }

  // a form being filled in or the arrows under the prices (data-drone-away="on"; order.js
  // switches it on and off): the drone fades out while it would hang in front of them
  const keepClear = [...document.querySelectorAll("[data-drone-away]")];
  function inTheWay(y) {
    return keepClear.some((el) => {
      if (el.getAttribute("data-drone-away") !== "on") return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && y > r.top - vh * 0.12 && y < r.bottom + vh * 0.05;
    });
  }

  const st = {
    away: 0, Y: 0, vY: 0, x: 0, lift: 0, heading: 0, roll: 0, pitch: 0,
    vx: 0, vy: 0, speed: 0, ready: false, on: null, fade: "", top: 0, lit: false,
  };
  const lineQ = new THREE.Quaternion(), bankQ = new THREE.Quaternion();
  const start = performance.now();
  let last = start;

  function frame(now) {
    const dt = Math.max(0.001, Math.min(0.05, (now - last) / 1000));
    last = now;
    const time = (now - start) / 1000;
    requestAnimationFrame(frame);
    if (document.hidden) return;

    if (dirty) {
      dirty = false;
      build();
    }
    const h = handoff.update(now);
    const range = handoff.r;
    const sy = window.scrollY;
    const live = !!(route && range);

    if (live !== st.on) {
      st.on = live;
      document.documentElement.classList.toggle("route-on", live);
      shadow.style.display = halo.style.display = canvas.style.display = live ? "" : "none";
      if (live && window.cdiMotion) route.parts.forEach((P) => window.cdiMotion.settle(P.el));
      if (!live) unclip();
    }
    if (!live) { st.ready = st.lit = false; return; }

    // Where it is down the page: a soft spring follows the scroll, so it speeds up and
    // slows down gently instead of darting. A big jump in scroll just moves it there.
    const tY = targetY(sy, range);
    if (!st.ready || reduceMotion || Math.abs(tY - st.Y) > vh * 1.5) {
      st.Y = tY;
      st.vY = 0;
    } else {
      const w = 3.4; // stiffness: lower is lazier
      const n = Math.ceil(dt / 0.012), step = dt / n;
      for (let i = 0; i < n; i++) {
        st.vY += (w * w * (tY - st.Y) - 2 * w * st.vY) * step;
        st.Y += st.vY * step;
      }
      if (Math.abs(tY - st.Y) < 0.2 && Math.abs(st.vY) < 2) { st.Y = tY; st.vY = 0; }
    }
    // a fast scroll never leaves it behind off screen: it gets carried along at the edge
    if (st.ready) {
      const lo = sy + vh * 0.14, hi = sy + vh * 0.86;
      if (st.Y < lo) { st.Y = lo; st.vY = Math.max(st.vY, 0); }
      if (st.Y > hi) { st.Y = hi; st.vY = Math.min(st.vY, 0); }
    }
    st.Y = clamp(st.Y, route.S.y, route.end.y);
    const pos = at(st.Y);

    // The drone hub: as the hub's screen slides into place, the drone leaves its side
    // and settles over the hub's middle, larger, and stays there while the hub is pinned.
    let dockW = 0, hubX = 0, hubY = 0, hubSz = 0;
    if (hubCore) {
      const r = hubCore.getBoundingClientRect();
      if (r.width > 0) {
        hubX = r.left + r.width / 2;
        const hy = r.top + r.height / 2;
        hubY = hy + sy;
        const off = hubStage ? Math.abs(hubStage.getBoundingClientRect().top) : Math.abs(hy - vh * 0.5);
        dockW = 1 - smooth(vh * 0.04, vh * 0.45, off);
        hubSz = Math.max(size, (r.width * 0.5) / span);
      }
    }
    // The sections light up and fade by the page's own position, followed closely but
    // smoothly, so a flick of the wheel doesn't make them jump.
    if (!st.lit || reduceMotion || Math.abs(sy - st.top) > vh * 1.2) st.top = sy;
    else st.top = lerp(st.top, sy, 1 - Math.exp(-dt * 11));
    if (Math.abs(sy - st.top) < 0.4) st.top = sy;
    st.lit = true;
    clipParts(st.Y, st.top, reduceMotion);
    const landing = route.trans[route.trans.length - 1].u;
    makeRoom(now, dt, pos.x, st.Y - sy, h >= 1 && dockW < 0.02 && landing < 0.15);
    const ex = lerp(pos.x + room.x * h, hubX, dockW), eY = lerp(st.Y + room.y * h, hubY, dockW);
    // the block its spotlight is on, if any
    let L = null;
    if (!reduceMotion) for (const T of route.trans) if (T.hit && T.aim > 0.001 && (!L || T.aim > L.aim)) L = T;
    // settled in the hub with its spotlight on, it shines where the hub's light is
    // (a point on screen that creative.js moves round the ring of services)
    const spotAt = window.cdiHubAim;
    if (!reduceMotion && dockW > 0.3 && spotAt) {
      hubL.hit.x = spotAt.x;
      hubL.hit.y = spotAt.y + sy;
      hubL.r = spotAt.r;
      hubL.aim = hubL.beam = smooth(0.3, 0.9, dockW);
      L = hubL;
    }

    // how it's moving over the page, smoothed
    const k = 1 - Math.exp(-dt * 4);
    st.vx = st.ready ? lerp(st.vx, (ex - st.x) / dt, k) : 0;
    st.vy = st.ready ? lerp(st.vy, (st.vY + room.vy) * (1 - dockW), k) : 0; // settled in the hub, the page moves, not the drone
    st.x = ex;
    st.lift = st.ready ? lerp(st.lift, pos.lift, 1 - Math.exp(-dt * 3)) : pos.lift;
    st.speed = Math.hypot(st.vx, st.vy);

    // Turning, all the way round: it faces the way it's flying and turns smoothly
    // into each new direction; hovering, it slowly turns on the spot to look about.
    const moving = smooth(25, 140, st.speed);
    let facing = Math.atan2(st.vx * TILT_SIN, st.vy || 0.001) + 0.35;
    let pull = moving;
    if (L) {
      // shining on a block, it turns to face it
      const look = L.aim * 0.9;
      const toward = Math.atan2((L.hit.x - ex) * TILT_SIN, L.hit.y - eY);
      facing += angleDiff(toward, facing) * clamp(look / Math.max(0.001, look + moving * 0.35), 0, 1);
      pull = Math.max(moving, look);
    }
    const idleSpin = reduceMotion ? 0 : 0.32 * (1 - pull);
    // blend the slow look-about with facing the way it flies, the short way round
    const want = st.heading + idleSpin * dt + angleDiff(facing, st.heading) * pull;
    const before = st.heading;
    const turnMax = 2.2 * dt; // never whips round
    st.heading = st.ready ? st.heading + clamp(angleDiff(want, st.heading) * (1 - Math.exp(-dt * 2.6)), -turnMax, turnMax) : facing;
    const turn = angleDiff(st.heading, before) / dt;
    // bank into turns and drifts, dip the nose when flying fast
    st.roll = lerp(st.roll, clamp(-turn * 0.2 - st.vx / 4000, -0.42, 0.42), 1 - Math.exp(-dt * 3));
    st.pitch = lerp(st.pitch, clamp(st.speed / 2400, 0, 1) * 0.45, 1 - Math.exp(-dt * 3));
    // taking off, its lamp starts where the page drone's lamp was pointing
    if (!st.ready) lamp.cur.copy(handoff.src.lamp);
    st.ready = true;

    // landing on the logo: it settles, shrinks to the logo's drone and fades into it
    const dock = smooth(0.6, 1, landing);
    const B = route.behind;
    const hidden = B ? smooth(0.5, 1, B.open.ou) * (1 - smooth(0, 0.5, B.close.cu)) : 0;
    const gone = inTheWay(eY - sy) ? 1 : 0;
    st.away = reduceMotion ? gone : lerp(st.away, gone, 1 - Math.exp(-dt * 5));
    if (Math.abs(st.away - gone) < 0.01) st.away = gone;
    const fade = (h > 0 ? 1 : 0) * (1 - smooth(0.9, 1, landing)) * (1 - hidden) * (1 - st.away);
    const looks = fade.toFixed(3) + " " + (fade * smooth(0.6, 1, h)).toFixed(3) + " " + (fade * smooth(0.3, 1, h)).toFixed(3);
    if (looks !== st.fade) {
      const [a, b, c] = looks.split(" ");
      canvas.style.opacity = a;
      halo.style.opacity = b;
      shadow.style.opacity = c;
      st.fade = looks;
    }
    if (fade <= 0) return;

    // floating free: a slow drift and a rise toward you as it crosses the screen
    const calm = (1 - clamp(st.speed / 900, 0, 1)) * (1 - dock);
    const drift = reduceMotion ? 0 : (vw < 761 ? 4 : 9) * calm;
    const bobX = Math.sin(time * 0.41) * drift;
    const bobY = Math.sin(time * 0.67 + 1.1) * drift * 0.7 + (reduceMotion ? 0 : Math.sin(time * 1.6) * 2.5 * calm);
    const depth = 1 + st.lift * 0.16 * (1 - dock) + (reduceMotion ? 0 : Math.sin(time * 0.29) * 0.035 * calm);
    const wobble = reduceMotion ? 0 : Math.sin(time * 0.6) * 0.06 * calm;
    lineQ.copy(VIEW_TILT)
      .multiply(qa.setFromAxisAngle(AY, lerp(st.heading + wobble, Math.round(st.heading / (Math.PI * 2)) * Math.PI * 2, dock)))
      .multiply(qb.setFromAxisAngle(AX, st.pitch * (1 - dock)))
      .multiply(qc.setFromAxisAngle(AZ, st.roll * (1 - dock)));

    const lx = ex + bobX * (1 - dockW * 0.6), ly = eY - sy + bobY * (1 - dockW * 0.6);
    const lsz = lerp(lerp(size * depth * room.s, hubSz, dockW), route.F.w * 0.45, dock);
    const src = handoff.src;
    let x, y, sz, rx, ry, eye;
    if (h >= 1 || !src.ok) {
      x = lx; y = ly; sz = lsz;
      rx = vw / 2; ry = vh / 2; eye = vh * EYE;
      rig.quaternion.copy(lineQ);
    } else {
      // taking over from the page drone: from its spot, size and pose into flight
      const e = ease(h);
      x = lerp(src.x, lx, e);
      y = lerp(src.y, ly, e);
      sz = src.size * Math.pow(lsz / src.size, e);
      rx = lerp(src.rx, vw / 2, e);
      ry = lerp(src.ry, vh / 2, e);
      eye = lerp(src.eye, vh * EYE, e);
      const arc = Math.sin(Math.PI * e);
      rig.quaternion.copy(src.q).slerp(lineQ, e);
      rig.quaternion.premultiply(bankQ.setFromAxisAngle(AZ, -arc * 0.25 * Math.sign(lx - src.x || 1)));
    }
    const wpp = view(rx, ry, eye);
    rig.position.set((x - rx) * wpp, -(y - ry) * wpp, 0);
    rig.scale.setScalar(sz * wpp);
    halo.style.transform = `translate(${f1(x)}px, ${f1(y)}px) translate(-50%, -50%)`;
    // the shadow falls further away and softens the higher it flies
    const high = 0.55 + (depth - 1) * 2.4;
    const swid = sz * (1.05 + (depth - 1) * 1.5);
    shadow.style.width = f1(swid) + "px";
    shadow.style.height = f1(swid * 0.36) + "px";
    shadow.style.transform = `translate(${f1(x + sz * 0.3 * high)}px, ${f1(y + sz * 0.7 * high)}px) translate(-50%, -50%)`;

    // The spotlights: the lamps swing round to the next block and their two beams reach out
    // to one spot on it. Where they meet, a pool of light shows, and the block lights up
    // from there.
    const on = L ? L.beam * (1 - dock) : 0;
    if (L) hitW.set((L.hit.x - rx) * wpp, -(L.hit.y - sy - ry) * wpp, 0);
    aimLamp(lamp, L ? hitW : null, L ? L.aim * (1 - dock) : 0, dt);
    lampGlow(lamp, on);
    if (on > 0.001) {
      rig.updateMatrixWorld(true);
      placeBeams(beam, lamp, hitW, (L.r ? L.r * 0.4 : spot * 0.95) * wpp, (L.r ? 0.2 : 0.36) * on);
      pool.position.copy(hitW);
      pool.scale.setScalar((L.r ? L.r * 1.5 : spot * 3) * wpp);
      // it fades as the block lights up, so it never washes over the words
      pool.material.opacity = on * (1 - smooth(0.08, 0.4, L.ou));
      pool.visible = true;
    } else {
      hideBeams(beam);
      pool.visible = false;
    }

    spinProps(props, dt);
    updateLights(materials, time);
    animateScene(scene, time);
    renderer.render(scene, camera);
    governor.tick(now);
  }
  // get its shaders ready in the background, so the moment it takes off never stutters
  renderer.compileAsync(scene, camera).catch(() => {});
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------------------
   Boot
   ------------------------------------------------------------------------- */
function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    const gl = window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"));
    if (!gl) return false;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext(); // only a test: hand the context straight back
    return true;
  } catch (e) {
    return false;
  }
}

if (webglAvailable()) {
  // The drone model downloads first (the logo stays in its place until then), and the
  // drones are set up just after the page has painted, so text and photos never wait
  // on the 3D work.
  const docEl = document.documentElement;
  const fail = (err) => console.warn("3D drone unavailable:", err);
  loadDroneModel().then(() => requestAnimationFrame(() => setTimeout(() => {
    docEl.classList.add("has-3d");
    try {
      const home = document.querySelector('[data-drone="home"]');
      if (home) initHome(home);
      document.querySelectorAll('[data-drone="inline"]').forEach((el, i) => initInline(el, i));
    } catch (err) {
      docEl.classList.remove("has-3d");
      fail(err);
      return;
    }
    // The drone that flies down the page is only needed once the visitor scrolls, so it
    // is built in the browser's next quiet moment. A page opened part way down (a link
    // to a section, or a reload) needs it straight away.
    const flight = () => { try { initFlight(); } catch (err) { fail(err); } };
    if (window.scrollY > 0 || location.hash) flight();
    else if (window.requestIdleCallback) requestIdleCallback(flight, { timeout: 1500 });
    else setTimeout(flight, 400);
  }, 0)));
}

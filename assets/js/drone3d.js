/* Complete Drone Imagery — real-time 3D drone (Three.js)
   The drone is modelled in code after the one in the company logo: a black
   quadcopter with white landing gear, silver motors and a gimbal camera.

   Two modes, chosen by markup:
   - data-drone="home"   One fixed, full-screen canvas. The drone hovers in the hero
                         ([data-drone-hero]), then flies into a top-down view inside
                         radar rings at [data-drone-anchor] as you scroll, and hides
                         once [data-drone-cover] slides over it.
   - data-drone="inline" A canvas inside that element (inner page headers).
   - Flight (every page with a drone, every screen size): as you scroll, the drone
                         flies down the page with the sections, keeping to one side of a
                         section and drifting gently across to the other side at each
                         boundary, until it lands on the logo in the footer. No line is
                         drawn; it casts a soft shadow on the page. A spring follows the
                         scroll so it never darts, it turns smoothly to face where it's
                         going and slowly turns on the spot while hovering. Each section
                         opens out from the side the drone comes from and closes toward
                         the side it heads to, so one section shows at a time.
   - Handoff: there is only ever one drone. When you start scrolling, the page drone
                         (the home drone once it has settled in the radar rings, or the
                         header drone on other pages) leaves its spot and flies onto the
                         route, shrinking as it goes. Scroll back up and it flies home.

   If WebGL or the CDN isn't available, the logo image inside each stage stays visible. */

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------------------------------------------------------------------------
   Model
   ------------------------------------------------------------------------- */
function buildDrone() {
  const M = {
    gloss: new THREE.MeshPhysicalMaterial({ color: 0x0b0b0b, roughness: 0.18, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.5 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x232323, map: carbonTexture(), roughness: 0.42, metalness: 0.45 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xeeeeee, roughness: 0.32, metalness: 0.05, clearcoat: 0.6 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xc4c4c4, roughness: 0.18, metalness: 1, envMapIntensity: 1.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.02, metalness: 0.9, clearcoat: 1 }),
    blade: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.4, metalness: 0.3, transparent: true, opacity: 0.8 }),
    led: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    ledDim: new THREE.MeshBasicMaterial({ color: 0x8a8a8a }),
    glow: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    strobe: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    blur: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.035, depthWrite: false, side: THREE.DoubleSide }),
    tip: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide })
  };

  const drone = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);

  function rod(a, b, r1, r2, mat, seg = 18) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), seg), mat);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    return mesh;
  }

  /* Body: carbon core, glossy dome over the front, white battery behind */
  const core = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.42, 2.1, 4, 0.16), M.carbon);
  drone.add(core);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.gloss);
  dome.scale.set(0.74, 0.34, 0.98);
  dome.position.set(0, 0.18, 0.22);
  drone.add(dome);

  const battery = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.26, 0.95, 4, 0.08), M.white);
  battery.position.set(0, 0.3, -0.62);
  drone.add(battery);

  const vent = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.04, 0.5, 2, 0.02), M.gloss);
  vent.position.set(0, 0.44, -0.62);
  drone.add(vent);

  /* Front sensor bar */
  const sensor = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.14, 0.1, 3, 0.04), M.white);
  sensor.position.set(0, 0.02, 1.06);
  drone.add(sensor);
  [-0.24, 0.24].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 20), M.glass);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(x, 0.02, 1.115);
    drone.add(eye);
  });

  /* Arms, motors and propellers */
  const props = [];
  const corners = [
    [1, 1, 1], [-1, 1, -1], [1, -1, -1], [-1, -1, 1] // [x, z, spin direction]
  ];
  corners.forEach(([sx, sz, dir]) => {
    const a = new THREE.Vector3(sx * 0.58, 0.04, sz * 0.72);
    const b = new THREE.Vector3(sx * 2.0, 0.24, sz * 1.72);
    drone.add(rod(a, b, 0.095, 0.068, M.carbon));

    const band = rod(
      new THREE.Vector3().lerpVectors(a, b, 0.78),
      new THREE.Vector3().lerpVectors(a, b, 0.84),
      0.076, 0.074, M.white
    );
    drone.add(band);

    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.26, 28), M.silver);
    motor.position.set(b.x, b.y + 0.06, b.z);
    drone.add(motor);
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.08, 28), M.gloss);
    bell.position.set(b.x, b.y + 0.23, b.z);
    drone.add(bell);
    // cooling fins round the motor
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.2, 0.05), M.carbon);
      fin.position.set(b.x + Math.cos(ang) * 0.215, b.y + 0.06, b.z + Math.sin(ang) * 0.215);
      fin.rotation.y = -ang;
      drone.add(fin);
    }

    const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), sz > 0 ? M.led : M.ledDim);
    led.position.set(b.x, b.y - 0.1, b.z);
    drone.add(led);
    // navigation lights: a soft steady glow at the front, a double-flash strobe at the back
    const halo = new THREE.Sprite(sz > 0 ? M.glow : M.strobe);
    halo.position.copy(led.position);
    halo.scale.setScalar(sz > 0 ? 0.42 : 0.9);
    drone.add(halo);

    const prop = new THREE.Group();
    prop.position.set(b.x, b.y + 0.3, b.z);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.08, 16), M.silver);
    prop.add(hub);
    const nut = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.09, 16), M.silver);
    nut.position.y = 0.08;
    prop.add(nut);

    const blades = new THREE.Group();
    for (let k = 0; k < 2; k++) {
      const s = new THREE.Shape();
      s.moveTo(0.06, -0.035);
      s.bezierCurveTo(0.3, -0.085, 0.7, -0.07, 1.05, -0.02);
      s.lineTo(1.05, 0.02);
      s.bezierCurveTo(0.7, 0.06, 0.3, 0.075, 0.06, 0.035);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      const blade = new THREE.Mesh(g, M.blade);
      blade.rotation.x = 0.16 * dir;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.016, 0.05), M.white);
      tip.position.set(0.98, 0.006, 0);
      const pivot = new THREE.Group();
      pivot.add(blade, tip);
      pivot.rotation.y = k * Math.PI;
      blades.add(pivot);
    }
    prop.add(blades);

    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.06, 64), M.blur);
    disc.rotation.x = -Math.PI / 2;
    prop.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.06, 72), M.tip);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    prop.add(ring);

    drone.add(prop);
    props.push({ blades, dir });
  });

  /* Landing gear: white curved struts and skids, echoing the arcs in the logo */
  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.5, -0.18, sz * 0.55),
        new THREE.Vector3(sx * 0.82, -0.62, sz * 0.66),
        new THREE.Vector3(sx * 1.02, -1.22, sz * 0.78)
      ]);
      drone.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.045, 10, false), M.white));
    });
    const skid = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 1.0, -1.1, -1.08),
      new THREE.Vector3(sx * 1.03, -1.24, -0.85),
      new THREE.Vector3(sx * 1.03, -1.24, 0.85),
      new THREE.Vector3(sx * 1.0, -1.1, 1.08)
    ]);
    drone.add(new THREE.Mesh(new THREE.TubeGeometry(skid, 40, 0.05, 10, false), M.white));
  });

  /* Gimbal camera */
  const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 20), M.carbon);
  mount.position.set(0, -0.3, 0.62);
  drone.add(mount);
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 12, 40, Math.PI), M.silver);
  yoke.rotation.z = Math.PI;
  yoke.rotation.y = Math.PI / 2;
  yoke.position.set(0, -0.42, 0.62);
  drone.add(yoke);
  const cam = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.5, 0.56, 4, 0.11), M.gloss);
  cam.position.set(0, -0.74, 0.64);
  drone.add(cam);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.2, 32), M.carbon);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, -0.74, 0.98);
  drone.add(barrel);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 32), M.glass);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, -0.74, 1.085);
  drone.add(lens);
  [0.2, 0.11].forEach((r) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 10, 48), M.white);
    ring.position.set(0, -0.74, 1.09);
    drone.add(ring);
  });

  /* Fine detail: the small parts that make it read as a real aircraft up close */
  // a bright trim line where the glossy dome meets the body
  const trim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.014, 8, 120), M.silver);
  trim.rotation.x = Math.PI / 2;
  trim.scale.set(0.745, 0.985, 1);
  trim.position.set(0, 0.18, 0.22);
  drone.add(trim);
  // GPS puck on top
  const gps = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.06, 32), M.white);
  gps.position.set(0, 0.52, -0.06);
  drone.add(gps);
  const gpsCap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.gloss);
  gpsCap.scale.set(1, 0.25, 1);
  gpsCap.position.set(0, 0.55, -0.06);
  drone.add(gpsCap);
  // battery grip ridges and charge lights on its back
  for (let k = 0; k < 4; k++) {
    const ridge = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.018, 0.035, 2, 0.008), M.gloss);
    ridge.position.set(0, 0.437, -0.86 - k * 0.05);
    drone.add(ridge);
  }
  [-0.15, -0.05, 0.05, 0.15].forEach((x, k) => {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), k < 3 ? M.led : M.ledDim);
    dot.position.set(x, 0.3, -1.095);
    drone.add(dot);
  });
  // light strip across the tail
  const strip = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.035, 0.03, 2, 0.012), M.led);
  strip.position.set(0, 0.06, -1.06);
  drone.add(strip);
  // sensors underneath and on the sides
  [-0.26, 0.26].forEach((x) => {
    const down = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 20), M.glass);
    down.position.set(x, -0.215, 0.82);
    drone.add(down);
  });
  [-1, 1].forEach((sx) => {
    const side = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 20), M.glass);
    side.rotation.z = Math.PI / 2;
    side.position.set(sx * 0.755, 0.02, 0.35);
    drone.add(side);
    // rubber feet on the ends of the skids
    [-1, 1].forEach((sz) => {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), M.carbon);
      foot.position.set(sx * 1.0, -1.1, sz * 1.08);
      drone.add(foot);
    });
  });
  // gimbal: a damping plate on four soft balls, and the motors either side of the camera
  const plate = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.03, 0.36, 2, 0.012), M.carbon);
  plate.position.set(0, -0.255, 0.62);
  drone.add(plate);
  [[-0.2, -0.13], [0.2, -0.13], [-0.2, 0.13], [0.2, 0.13]].forEach(([x, z]) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), M.white);
    ball.position.set(x, -0.232, 0.62 + z);
    drone.add(ball);
  });
  [-1, 1].forEach((sx) => {
    const gm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 28), M.silver);
    gm.rotation.z = Math.PI / 2;
    gm.position.set(sx * 0.335, -0.74, 0.64);
    drone.add(gm);
    const gc = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 24), M.gloss);
    gc.rotation.z = Math.PI / 2;
    gc.position.set(sx * 0.375, -0.74, 0.64);
    drone.add(gc);
  });
  // a second glass element deep in the lens, so it catches the light like real optics
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.085, 32), new THREE.MeshPhysicalMaterial({ color: 0x1c1c1c, roughness: 0, metalness: 1, clearcoat: 1 }));
  inner.position.set(0, -0.74, 1.097);
  drone.add(inner);

  // where the camera lens is, for the scan beam
  const lensMark = new THREE.Object3D();
  lensMark.position.set(0, -0.78, 1.1);
  drone.add(lensMark);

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

  return { rig, props, materials: M, lensMark };
}

/* A carbon-fibre weave, for the arms and body core */
let carbonTex = null;
function carbonTexture() {
  if (carbonTex) return carbonTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      // alternate tows run across and down, each shaded along its length
      const across = (x + y) % 2 === 0;
      const grd = across ? g.createLinearGradient(x * 16, 0, x * 16 + 16, 0) : g.createLinearGradient(0, y * 16, 0, y * 16 + 16);
      grd.addColorStop(0, "#9a9a9a");
      grd.addColorStop(0.5, "#ffffff");
      grd.addColorStop(1, "#9a9a9a");
      g.fillStyle = grd;
      g.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  carbonTex = new THREE.CanvasTexture(c);
  carbonTex.wrapS = carbonTex.wrapT = THREE.RepeatWrapping;
  carbonTex.repeat.set(3, 3);
  carbonTex.colorSpace = THREE.SRGBColorSpace;
  return carbonTex;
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

/* The scan beam: a soft cone of light from the drone's camera down to the ground,
   with a ring where it lands. */
function buildBeam() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, "rgba(255,255,255,0.55)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.16)");
  grd.addColorStop(1, "rgba(255,255,255,0.04)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(c);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(1, 1, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 72),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  );
  ring.rotation.x = -Math.PI / 2;
  return { cone, ring };
}

const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vUp = new THREE.Vector3(0, 1, 0);
/* Aim the beam from the lens straight down onto the terrain and return where it lands */
function aimBeam(beam, terrain, lensMark, radius, strength, time) {
  lensMark.getWorldPosition(vA);               // apex, in world space
  vB.copy(vA);
  terrain.group.worldToLocal(vB);              // into ground space
  const fx = vB.x, fz = vB.z;
  vB.y = terrain.groundAt(fx, fz) - 0.02;      // straight down onto the ground
  beam.ring.position.copy(vB);
  beam.ring.scale.setScalar(radius * (1 + 0.04 * Math.sin(time * 3)));
  terrain.group.localToWorld(vB);              // landing point, back in world space
  const dir = vB.clone().sub(vA);
  const len = dir.length();
  beam.cone.position.copy(vA).addScaledVector(dir, 0.5);
  beam.cone.quaternion.setFromUnitVectors(vUp, dir.normalize().negate());
  beam.cone.scale.set(radius, len, radius);
  beam.cone.material.opacity = 0.42 * strength;
  beam.ring.material.opacity = (0.16 + 0.06 * Math.sin(time * 3)) * strength;
  beam.cone.visible = beam.ring.visible = strength > 0.001;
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
  src: { x: 0, y: 0, size: 1, q: new THREE.Quaternion(), rx: 0, ry: 0, eye: 1, ok: false },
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

  const { rig, props, materials, lensMark } = buildDrone();
  const radar = buildRings();
  scene.add(radar.group, rig);
  // the drone's scan beam and the ring where it lands. The ground it lands on is
  // there but not drawn: the dotted ground under the hero was removed at the
  // client's request, so only the beam and ring show.
  const terrain = buildTerrain({
    cols: 2, rows: 2, width: 30, depth: 20,
    px: 1.25 * renderer.getPixelRatio(), glow: 0.9,
  });
  terrain.points.visible = false;
  const beam = buildBeam();
  terrain.group.add(beam.ring);
  scene.add(terrain.group, beam.cone);

  let vw = 0, vh = 0, wpp = 0;
  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    wpp = worldPerPixel(vh);
  }
  resize();
  window.addEventListener("resize", resize);

  const state = { x: 0, y: 0, size: 0, t: 0, ready: false };
  let start = performance.now();
  let last = start;

  function target() {
    const h = heroAnchor.getBoundingClientRect();
    const hx = h.left + h.width / 2;
    const hy = h.top + h.height / 2;
    const hs = Math.min(h.width, h.height * 1.75) * (vw < 640 ? 0.8 : 0.95); // leave room for the props on phones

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
    return { x: lerp(hx, wx, t) + swoop, y: lerp(startY, endY, t), size: lerp(hs, ws, t), t };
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
      state.ready = true;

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
      hs.ok = true;
      rig.visible = handoff.update(now) <= 0;

      // the beam onto the (hidden) ground under the hero; it goes once the drone
      // heads down to "Who we are"
      const hr = root.getBoundingClientRect();
      const ground = intro * (1 - smooth(0, 0.3, state.t)) * (hr.bottom > 0 ? 1 : 0);
      terrain.group.visible = ground > 0.001;
      if (terrain.group.visible) {
        const gy = hr.top + hr.height * (vw < 640 ? 0.97 : 0.93);
        terrain.group.position.set(-pointer.sx * 0.25, -(gy - vh / 2) * wpp, 0);
        terrain.group.rotation.set(0.03 + pointer.sy * 0.015, pointer.sx * 0.05, 0);
        terrain.group.scale.set(1, 0.5, 1);
        terrain.mat.opacity = ground;
        rig.updateMatrixWorld(true);
        terrain.group.updateMatrixWorld(true);
        const strength = rig.visible ? ground * smooth(0.4, 1, intro) : 0;
        aimBeam(beam, terrain, lensMark, rig.scale.x * 0.26, strength, time);
      } else {
        beam.cone.visible = false;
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
      const showing = rig.visible || radar.group.visible || beam.cone.visible || terrain.group.visible;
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
  const { rig, props, materials, lensMark } = buildDrone();
  scene.add(rig);
  const terrain = buildTerrain({
    cols: mobile ? 70 : 100, rows: mobile ? 34 : 46, width: 9, depth: 9,
    px: 1.25 * renderer.getPixelRatio(), glow: 1.6, oval: true,
  });
  const beam = buildBeam();
  terrain.group.add(beam.ring);
  scene.add(terrain.group, beam.cone);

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
      const size = Math.min(w, h * 1.6) * 0.8;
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
        const strength = rig.visible ? smooth(0.4, 1, intro) : 0;
        const hit = aimBeam(beam, terrain, lensMark, rig.scale.x * 0.26, strength, time);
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
   below it. Each section opens out from the side the drone comes from and closes
   toward the side it heads to, so one section shows at a time.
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
  const { rig, props, materials } = buildDrone();
  scene.add(rig);

  let vw = 0, vh = 0, size = 60, route = null, dirty = true;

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
      if (parts.length > 1) parts.forEach((p) => list.push(p));
      else list.push(el);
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
    const m = Math.max(size * 0.58, small ? 0 : Math.min(contentL * 0.5, 70)); // keeps the propellers on screen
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
    const reach = (h) => clamp(Math.min(vh * 0.2, h * 0.35), 30, 220);
    const glide = (h) => Math.min(vh * 0.45, h * 0.5);
    let prev = S.y;

    // from the page drone out to the first side
    const y1 = Math.max(rects[0].top + glide(rects[0].height), S.y + vh * 0.5);
    cross.push({ y0: S.y, y1, x0: S.x, x1: side(0) });
    trans.push({ ya: S.y, yb: Math.max(rects[0].top + reach(rects[0].height), S.y + 160), fx: S.x, tx: side(0) });
    prev = y1;
    // across at every boundary
    for (let i = 0; i < stops.length - 1; i++) {
      const a = rects[i], b = rects[i + 1];
      const yb = (a.bottom + b.top) / 2;
      const C = Math.min(glide(a.height), glide(b.height));
      const c0 = Math.max(yb - C, prev);
      const c1 = Math.max(yb + C, c0 + vh * 0.3);
      cross.push({ y0: c0, y1: c1, x0: side(i), x1: side(i + 1) });
      const D = Math.min(reach(a.height), reach(b.height));
      const t0 = Math.max(yb - D, trans[trans.length - 1].yb);
      trans.push({ ya: t0, yb: Math.max(yb + D, t0 + 60), fx: side(i), tx: side(i + 1) });
      prev = c1;
    }
    // and from the last section down onto the logo
    const last = rects[rects.length - 1];
    const l0 = Math.max(last.bottom - glide(last.height), prev);
    const end = { x: F.x, y: Math.max(F.y, l0 + vh * 0.4) };
    cross.push({ y0: l0, y1: end.y, x0: side(stops.length - 1), x1: F.x });
    const t0 = Math.max(last.bottom - reach(last.height), trans[trans.length - 1].yb);
    trans.push({ ya: t0, yb: Math.max(end.y, t0 + 120), fx: side(stops.length - 1), tx: F.x, last: true });

    halo.style.width = halo.style.height = Math.round(size * 2) + "px";

    // what opens and closes at each boundary: the section above closes, the one below opens
    const els = [head, ...stops, footer].filter(Boolean);
    const parts = els.map((el, i) => ({
      el,
      rect: docRect(el, sy),
      open: i === 0 ? null : trans[i - 1] || null,
      close: trans[i] || null,
      clip: null,
      // a section marked data-drone-behind is clipped layer by layer instead, so its
      // content can sit above the drone while its background stays below
      layers: el.hasAttribute("data-drone-behind") ? Array.from(el.children) : [el],
    }));
    // where there's no margin for it to show in, it fades out while it's behind a section
    const behind = vw < 1240 ? parts.find((P) => P.layers[0] !== P.el && P.open && P.close) : null;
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

  // Open and close the sections: a circle growing from the corner the drone comes from,
  // or shrinking into the corner it heads to.
  const easeIO = (t) => t * t * (3 - 2 * t);
  function clipParts(Y, off) {
    const focused = document.activeElement;
    const keyFocus = focused && focused !== document.body && focused.matches(":focus-visible");
    route.trans.forEach((T) => { T.u = easeIO(clamp((Y - T.ya) / Math.max(1, T.yb - T.ya), 0, 1)); });
    route.parts.forEach((P) => {
      const o = P.open ? P.open.u : 1;
      const c = P.close ? P.close.u : 0;
      const w = P.rect.width, h = P.rect.height;
      let clip = "";
      if (off || (keyFocus && P.el.contains(focused))) {
        clip = "";
      } else if (o <= 0 || c >= 1) {
        clip = "circle(0px at 0px 0px)";
      } else if (o < 1) {
        const cx = P.open.fx - P.rect.left;
        const reachR = Math.hypot(Math.max(cx, w - cx), Math.min(h, vh * 1.2)) * 1.04;
        clip = `circle(${f1(reachR * o)}px at ${f1(cx)}px 0px)`;
      } else if (c > 0) {
        const cx = P.close.tx - P.rect.left;
        const reachR = Math.hypot(Math.max(cx, w - cx), Math.min(h, vh * 1.2)) * 1.04;
        clip = `circle(${f1(reachR * (1 - c))}px at ${f1(cx)}px ${f1(h)}px)`;
      }
      if (clip !== P.clip) {
        P.layers.forEach((l) => { l.style.clipPath = clip; });
        P.clip = clip;
      }
    });
    // the radar rings round the home drone go with the "Who we are" section
    handoff.headOpen = route.parts[0].close ? 1 - route.parts[0].close.u : 1;
  }
  function unclip() {
    if (!route) return;
    route.parts.forEach((P) => { if (P.clip) { P.layers.forEach((l) => { l.style.clipPath = ""; }); P.clip = ""; } });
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

  const st = {
    Y: 0, vY: 0, x: 0, lift: 0, heading: 0, roll: 0, pitch: 0,
    vx: 0, vy: 0, speed: 0, ready: false, on: null, fade: "",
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
    if (!live) { st.ready = false; return; }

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

    // how it's moving over the page, smoothed
    const k = 1 - Math.exp(-dt * 4);
    st.vx = st.ready ? lerp(st.vx, (pos.x - st.x) / dt, k) : 0;
    st.vy = st.ready ? lerp(st.vy, st.vY, k) : 0;
    st.x = pos.x;
    st.lift = st.ready ? lerp(st.lift, pos.lift, 1 - Math.exp(-dt * 3)) : pos.lift;
    st.speed = Math.hypot(st.vx, st.vy);

    // Turning, all the way round: it faces the way it's flying and turns smoothly
    // into each new direction; hovering, it slowly turns on the spot to look about.
    const moving = smooth(25, 140, st.speed);
    const facing = Math.atan2(st.vx * TILT_SIN, st.vy || 0.001) + 0.35;
    const idleSpin = reduceMotion ? 0 : 0.32 * (1 - moving);
    // blend the slow look-about with facing the way it flies, the short way round
    const want = st.heading + idleSpin * dt + angleDiff(facing, st.heading) * moving;
    const before = st.heading;
    const turnMax = 2.2 * dt; // never whips round
    st.heading = st.ready ? st.heading + clamp(angleDiff(want, st.heading) * (1 - Math.exp(-dt * 2.6)), -turnMax, turnMax) : facing;
    const turn = angleDiff(st.heading, before) / dt;
    // bank into turns and drifts, dip the nose when flying fast
    st.roll = lerp(st.roll, clamp(-turn * 0.2 - st.vx / 4000, -0.42, 0.42), 1 - Math.exp(-dt * 3));
    st.pitch = lerp(st.pitch, clamp(st.speed / 2400, 0, 1) * 0.45, 1 - Math.exp(-dt * 3));
    st.ready = true;

    // the sections open and close as it goes
    clipParts(st.Y, reduceMotion);

    // landing on the logo: it settles, shrinks to the logo's drone and fades into it
    const landing = route.trans[route.trans.length - 1].u;
    const dock = smooth(0.6, 1, landing);
    const B = route.behind;
    const hidden = B ? smooth(0.5, 1, B.open.u) * (1 - smooth(0, 0.5, B.close.u)) : 0;
    const fade = (h > 0 ? 1 : 0) * (1 - smooth(0.9, 1, landing)) * (1 - hidden);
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

    const lx = pos.x + bobX, ly = st.Y - sy + bobY;
    const lsz = lerp(size * depth, route.F.w * 0.45, dock);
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
  // The fallback logo makes way now. The drones are set up just after the page first
  // paints, so text and photos never wait on the 3D work.
  const docEl = document.documentElement;
  docEl.classList.add("has-3d");
  const fail = (err) => console.warn("3D drone unavailable:", err);
  requestAnimationFrame(() => setTimeout(() => {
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
  }, 0));
}

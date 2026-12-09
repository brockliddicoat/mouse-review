// The 3D view. This module (and three.js with it) is only fetched when a model is about to be shown,
// so everything else on the site works even if it cannot load.
//
// Models are GLB files in the mouse frame, millimetres: +X right, +Y forward, +Z up, Z = 0 on the pad.
// The mesh named "body" is the printed part; any other mesh is drawn darker as a context part.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAND_COUNT, bandColors, tokenColor } from './ramp.js';
import { fileBytes } from './seal.js';

const FOV = 24;
const CREASE = THREE.MathUtils.degToRad(38);
const UP = new THREE.Vector3(0, 0, 1);
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

// Direction from the model to the camera. "under" looks up into the open underside,
// which is where the structure is.
const VIEWS = {
  under: [0.5, -0.62, -0.6],
  top: [0.5, -0.68, 0.54],
  side: [1, -0.002, 0.07],
  front: [0.002, 1, 0.1],
};

const loader = new GLTFLoader();

const reducedMotion = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

function readColors() {
  return {
    paper: new THREE.Color(tokenColor('--paper')),
    model: new THREE.Color(tokenColor('--model')),
    part: new THREE.Color(tokenColor('--model-part')),
    cut: new THREE.Color(tokenColor('--model-cut')),
    ink: new THREE.Color(tokenColor('--ink')),
    bands: bandColors().map((hex) => new THREE.Color(hex)),
  };
}

// ---------------------------------------------------------------- loading

/** Copy positions out of whatever layout the file used, already moved into the mouse frame. */
function plainGeometry(source, matrix) {
  const src = source.getAttribute('position');
  const arr = new Float32Array(src.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < src.count; i++) {
    v.fromBufferAttribute(src, i).applyMatrix4(matrix);
    arr[3 * i] = v.x; arr[3 * i + 1] = v.y; arr[3 * i + 2] = v.z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  if (source.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(source.index.array), 1));
  return g;
}

/**
 * -> [{ name, isBody, geometry, count, map }]
 * count: vertices in the file (what a stress field must match)
 * map:   for each drawn vertex, the file vertex it came from (null when they are the same)
 */
async function loadParts(url, smooth) {
  const gltf = await loader.parseAsync(await fileBytes(url), '');     // one self-contained GLB, sealed or not
  const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!root) throw new Error('The model file has no scene in it.');
  root.updateMatrixWorld(true);
  const found = [];
  root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.getAttribute('position')) found.push(o); });
  if (!found.length) throw new Error('The model file has no mesh in it.');

  const nameOf = (o) => String((o.userData && o.userData.name) || o.name || '').toLowerCase();
  const vertexCount = (o) => o.geometry.getAttribute('position').count;
  let body = found.find((o) => nameOf(o) === 'body') || found.find((o) => nameOf(o).startsWith('body'));
  if (!body) body = found.reduce((a, b) => (vertexCount(b) > vertexCount(a) ? b : a));

  const parts = found.map((o) => {
    const base = plainGeometry(o.geometry, o.matrixWorld);
    const count = base.getAttribute('position').count;
    let geometry = base;
    let map = null;
    if (smooth) {
      map = base.index ? Uint32Array.from(base.index.array) : null;
      geometry = toCreasedNormals(base, CREASE);
      if (geometry !== base) base.dispose();
    }
    return { name: nameOf(o), isBody: o === body, geometry, count, map };
  });

  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach((m) => m.dispose());
  });
  return parts;
}

// ---------------------------------------------------------------- lights and framing

function makeRig(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.45);
  const key = new THREE.DirectionalLight(0xffffff, 1.75);
  const fill = new THREE.DirectionalLight(0xffffff, 0.4);
  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  scene.add(hemi, key, key.target, fill, fill.target, rim, rim.target);
  return { hemi, key, fill, rim };
}

const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _back = new THREE.Vector3();

/** The lights ride with the camera, like a studio turntable: whatever you look at is lit. */
function aimRig(rig, camera, target, radius) {
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  _right.set(e[0], e[1], e[2]);
  _up.set(e[4], e[5], e[6]);
  _back.set(e[8], e[9], e[10]);
  const place = (light, r, u, b) => {
    light.position.copy(target).addScaledVector(_right, r * radius).addScaledVector(_up, u * radius).addScaledVector(_back, b * radius);
    light.target.position.copy(target);
    light.target.updateMatrixWorld();
  };
  place(rig.key, -1.3, 1.5, 1.5);
  place(rig.fill, 1.7, -0.3, 0.8);
  place(rig.rim, 0.5, 1.1, -1.8);
  rig.hemi.position.copy(_up);
}

/** A few thousand points of the model: enough to frame it by its real outline, not by its box. */
function samplePoints(parts) {
  const out = [];
  for (const p of parts) {
    const a = p.geometry.getAttribute('position').array;
    const n = a.length / 3;
    const step = Math.max(1, Math.floor(n / 5000));
    for (let i = 0; i < n; i += step) out.push(a[3 * i], a[3 * i + 1], a[3 * i + 2]);
  }
  return Float32Array.from(out);
}

/**
 * Where the camera must sit, looking along -dir, for every point to be in frame with `margin` to spare.
 * -> { distance, target }.  With `center` the look-at point is nudged so the outline sits in the
 * middle of the picture (for stills); without it the point given is kept (so the model turns about it).
 */
function frame(camera, points, lookAt, dir, margin, center) {
  const forward = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, UP);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  const target = lookAt.clone();
  let d = 1;
  for (let pass = 0; pass < (center ? 4 : 1); pass++) {
    d = 1;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] - target.x; const y = points[i + 1] - target.y; const z = points[i + 2] - target.z;
      const along = x * dir.x + y * dir.y + z * dir.z;
      const r = Math.abs(x * right.x + y * right.y + z * right.z);
      const u = Math.abs(x * up.x + y * up.y + z * up.z);
      d = Math.max(d, along + r / tanH, along + u / tanV);
    }
    if (!center) break;
    // where does the outline sit on screen from here?  move the look-at point to its middle
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] - target.x; const y = points[i + 1] - target.y; const z = points[i + 2] - target.z;
      const depth = d - (x * dir.x + y * dir.y + z * dir.z);
      const sx = (x * right.x + y * right.y + z * right.z) / depth;
      const sy = (x * up.x + y * up.y + z * up.z) / depth;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    }
    target.addScaledVector(right, ((x0 + x1) / 2) * d).addScaledVector(up, ((y0 + y1) / 2) * d);
  }
  return { distance: d * margin, target };
}

function toSpherical(v) {
  const r = v.length() || 1;
  return { r, phi: Math.acos(THREE.MathUtils.clamp(v.z / r, -1, 1)), theta: Math.atan2(v.y, v.x) };
}

function fromSpherical(sph, out) {
  const s = Math.sin(sph.phi);
  return out.set(sph.r * s * Math.cos(sph.theta), sph.r * s * Math.sin(sph.theta), sph.r * Math.cos(sph.phi));
}

// ---------------------------------------------------------------- materials

const STRESS_FRAGMENT = `
#include <color_fragment>
if ( uOverlay > 0.5 ) {
  float sx = clamp( vStress * uScale, 0.0, 0.9999 ) * ${BAND_COUNT}.0;
  int s0 = int( floor( sx ) );
  int s1 = min( s0 + 1, ${BAND_COUNT - 1} );
  float sw = max( fwidth( sx ), 1e-5 );
  diffuseColor.rgb = mix( uBands[ s0 ], uBands[ s1 ], smoothstep( 1.0 - sw, 1.0, fract( sx ) ) );
}
`;

function bodyMaterial(color, plane, uniforms) {
  const mat = new THREE.MeshLambertMaterial({ color, clippingPlanes: plane ? [plane] : null });
  if (uniforms) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uOverlay = uniforms.uOverlay;
      shader.uniforms.uScale = uniforms.uScale;
      shader.uniforms.uBands = uniforms.uBands;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float stress;\nvarying float vStress;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStress = stress;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vStress;\nuniform float uOverlay;\nuniform float uScale;\nuniform vec3 uBands[ ${BAND_COUNT} ];`)
        .replace('#include <color_fragment>', STRESS_FRAGMENT);
    };
    mat.customProgramCacheKey = () => 'stress-bands';
  }
  return mat;
}

/** Boards and other context parts are drawn as a ghost, so the structure behind them stays visible. */
function ghostMaterial(color, plane) {
  return new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, clippingPlanes: plane ? [plane] : null });
}

/**
 * When the model is sliced, the inside faces are painted one flat colour.
 * For a closed solid that fills the cut exactly, like a section drawing.
 */
function capMaterial(color, plane) {
  return new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, clippingPlanes: [plane] });
}

// ---------------------------------------------------------------- the interactive viewer

export class Viewer {
  /** @param {HTMLElement} host an element with a size; the canvas fills it */
  constructor(host) {
    this.host = host;
    this.disposed = false;
    this.onPose = null;      // (pose) => void, called when the camera moves
    this.onRender = null;    // () => void, called after every frame
    this.userMoved = false;
    this.viewName = 'under';
    this.section = null;
    this.fields = new Map();
    this.parts = [];
    this.body = null;
    this.box = null;
    this.center = new THREE.Vector3();
    this.radius = 80;
    this._raf = 0;
    this._tween = 0;
    this._quiet = false;

    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    this.canvas = canvas;
    host.prepend(canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 4000);
    this.camera.up.copy(UP);
    this.camera.position.set(100, -120, -110);
    this.rig = makeRig(this.scene);
    this.colors = readColors();
    this.renderer.setClearColor(this.colors.paper, 1);

    this.plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e9);
    this.uniforms = { uOverlay: { value: 0 }, uScale: { value: 1 }, uBands: { value: this.colors.bands } };

    // A light straight overhead that adds no brightness; it only draws the soft contact shadow.
    this.sun = new THREE.DirectionalLight(0xffffff, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(512, 512);
    this.sun.shadow.radius = 9;
    this.sun.shadow.blurSamples = 16;
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShadowMaterial({ color: this.colors.ink, opacity: 0.14, depthWrite: false }),
    );
    this.ground.receiveShadow = true;
    this.ground.visible = false;
    this.groundZ = 0;
    this.scene.add(this.sun, this.sun.target, this.ground);

    // Scrolling the page past the viewer must not zoom it: the wheel only zooms after a click or tap.
    canvas.addEventListener('pointerdown', () => { try { canvas.focus({ preventScroll: true }); } catch (e) { canvas.focus(); } });
    this.controls = new OrbitControls(this.camera, canvas);
    // A finger moving up or down over the model scrolls the page, as it would anywhere else;
    // a sideways swipe turns the model (and may then go on in any direction).
    canvas.style.touchAction = 'pan-y';
    this.controls.enableDamping = false;
    this.controls.enableZoom = false;
    this.controls.rotateSpeed = 0.9;
    this.controls.zoomSpeed = 1.1;
    this.controls.panSpeed = 0.8;
    this.controls.addEventListener('start', () => { this._stopTween(); this.userMoved = true; });
    this.controls.addEventListener('change', () => this._moved());
    canvas.addEventListener('focus', () => { this.controls.enableZoom = true; });
    canvas.addEventListener('blur', () => { this.controls.enableZoom = false; });
    canvas.addEventListener('keydown', (e) => this._key(e));
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', () => { this.renderer.shadowMap.needsUpdate = true; this.requestRender(); });

    this._observer = new ResizeObserver(() => this._resize());
    this._observer.observe(host);
    this._resize();
  }

  setLabel(text) { this.canvas.setAttribute('aria-label', text); }

  /** Load a model. Resolves with { hasParts, vertexCount }. */
  async load(url, view) {
    const parts = await loadParts(url, true);
    if (this.disposed) { parts.forEach((p) => p.geometry.dispose()); return null; }
    this._clearModel();
    const box = new THREE.Box3();
    for (const p of parts) {
      const g = p.geometry;
      g.computeBoundingBox();
      box.union(g.boundingBox);
      if (p.isBody) {
        g.setAttribute('stress', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
        p.mesh = new THREE.Mesh(g, bodyMaterial(this.colors.model, this.plane, this.uniforms));
        p.mesh.castShadow = true;
        p.cap = new THREE.Mesh(g, capMaterial(this.colors.cut, this.plane));
        p.cap.visible = false;
        this.scene.add(p.mesh, p.cap);
        this.body = p;
      } else {
        p.mesh = new THREE.Mesh(g, ghostMaterial(this.colors.part, this.plane));
        p.mesh.renderOrder = 2;
        p.cap = null;
        this.scene.add(p.mesh);
      }
    }
    this.parts = parts;
    this.points = samplePoints(parts);
    this.box = box;
    box.getCenter(this.center);
    this.radius = box.getSize(new THREE.Vector3()).length() / 2;

    // contact shadow
    const size = box.getSize(new THREE.Vector3());
    this.groundZ = box.min.z;
    const reach = Math.max(size.x, size.y) * 0.5 + 24;
    this.ground.scale.set(reach * 2, reach * 2, 1);
    this.ground.position.set(this.center.x, this.center.y, this.groundZ - 0.05);
    this.sun.position.set(this.center.x, this.center.y, box.max.z + 60);
    this.sun.target.position.set(this.center.x, this.center.y, this.groundZ);
    this.sun.target.updateMatrixWorld();
    const sc = this.sun.shadow.camera;
    sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach;
    sc.near = 1; sc.far = size.z + 80;
    sc.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;

    this.camera.near = Math.max(0.5, this.radius / 60);
    this.camera.far = this.radius * 40;
    this.camera.updateProjectionMatrix();
    this.setView(view || 'under', false);
    return { hasParts: parts.some((p) => !p.isBody), vertexCount: this.body ? this.body.count : 0 };
  }

  _clearModel() {
    for (const p of this.parts) {
      this.scene.remove(p.mesh);
      p.geometry.dispose();
      p.mesh.material.dispose();
      if (p.cap) { this.scene.remove(p.cap); p.cap.material.dispose(); }
    }
    this.parts = [];
    this.points = null;
    this.body = null;
    this.fields.clear();
  }

  // ---- camera

  setView(name, animate) {
    if (!this.box) return;
    const key = VIEWS[name] ? name : 'under';
    const dir = new THREE.Vector3().fromArray(VIEWS[key]).normalize();
    const target = this.center.clone();
    const dist = frame(this.camera, this.points, target, dir, 1.1, false).distance;
    this.viewName = key;
    this.userMoved = false;
    this.controls.minDistance = dist * 0.15;
    this.controls.maxDistance = dist * 4;
    this._moveTo(target.clone().addScaledVector(dir, dist), target, animate !== false && !reducedMotion());
  }

  _moveTo(position, target, animate) {
    this._stopTween();
    if (!animate) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.camera.lookAt(target);
      this.controls.update();
      this._moved();
      return;
    }
    const t0 = this.controls.target.clone();
    const a = toSpherical(this.camera.position.clone().sub(t0));
    const b = toSpherical(position.clone().sub(target));
    let turn = b.theta - a.theta;
    turn = ((turn + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    const began = performance.now();
    const offset = new THREE.Vector3();
    const step = (now) => {
      const u = Math.min(1, (now - began) / 320);
      const k = 1 - Math.pow(1 - u, 3);
      const tgt = t0.clone().lerp(target, k);
      fromSpherical({ r: a.r + (b.r - a.r) * k, phi: a.phi + (b.phi - a.phi) * k, theta: a.theta + turn * k }, offset);
      this.camera.position.copy(tgt).add(offset);
      this.controls.target.copy(tgt);
      this.camera.lookAt(tgt);
      this.controls.update();
      this._moved();
      this._tween = u < 1 ? requestAnimationFrame(step) : 0;
    };
    this._tween = requestAnimationFrame(step);
  }

  _stopTween() {
    if (this._tween) cancelAnimationFrame(this._tween);
    this._tween = 0;
  }

  /** Turn the camera around the model by hand (keyboard). Angles in radians. */
  orbitBy(dTheta, dPhi, zoom) {
    this._stopTween();
    this.userMoved = true;
    const target = this.controls.target;
    const sph = toSpherical(this.camera.position.clone().sub(target));
    sph.theta += dTheta;
    sph.phi = THREE.MathUtils.clamp(sph.phi + dPhi, 0.03, Math.PI - 0.03);
    sph.r = THREE.MathUtils.clamp(sph.r * (zoom || 1), this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(target).add(fromSpherical(sph, new THREE.Vector3()));
    this.camera.lookAt(target);
    this.controls.update();
    this._moved();
  }

  _key(e) {
    const step = Math.PI / 18;
    let used = true;
    switch (e.key) {
      case 'ArrowLeft': this.orbitBy(-step, 0); break;
      case 'ArrowRight': this.orbitBy(step, 0); break;
      case 'ArrowUp': this.orbitBy(0, -step); break;
      case 'ArrowDown': this.orbitBy(0, step); break;
      case '+': case '=': this.orbitBy(0, 0, 0.85); break;
      case '-': case '_': this.orbitBy(0, 0, 1 / 0.85); break;
      case 'Home': case '0': this.setView(this.viewName); break;
      default: used = false;
    }
    if (used) e.preventDefault();
  }

  getPose() {
    return { position: this.camera.position.toArray(), target: this.controls.target.toArray() };
  }

  /** Copy another viewer's camera exactly (both models share the mouse frame). */
  setPose(pose) {
    this._stopTween();
    this._quiet = true;
    this.userMoved = true;
    this.camera.position.fromArray(pose.position);
    this.controls.target.fromArray(pose.target);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this._quiet = false;
    this.requestRender();
  }

  _moved() {
    this.requestRender();
    if (this.onPose && !this._quiet) this.onPose(this.getPose());
  }

  /** Where a point of the mouse frame lands on the canvas, in CSS pixels. */
  toScreen(point) {
    const v = new THREE.Vector3().fromArray(point).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.host.clientWidth,
      y: (-v.y * 0.5 + 0.5) * this.host.clientHeight,
      inView: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1,
      cut: this.plane.distanceToPoint(new THREE.Vector3().fromArray(point)) < 0,
    };
  }

  // ---- slicing

  /**
   * axis: 'x' | 'y' | 'z' | null.  t: 0 (nothing removed) .. 1 (everything removed).
   * The knife enters from the side that faces the camera when the axis is chosen.
   * -> { at } position of the cut along that axis in mm (mouse frame), or null when off.
   */
  setSection(axis, t) {
    if (!axis || !AXES[axis] || !this.box) {
      this.section = null;
      this.plane.constant = 1e9;
      for (const p of this.parts) if (p.cap) p.cap.visible = false;
      this.requestRender();
      return null;
    }
    if (!this.section || this.section.axis !== axis) {
      const facing = this.camera.position[axis] - this.controls.target[axis];
      this.section = { axis, sign: facing >= 0 ? 1 : -1 };
    }
    const sign = this.section.sign;
    const lo = this.box.min[axis];
    const hi = this.box.max[axis];
    const at = sign > 0 ? hi - t * (hi - lo) : lo + t * (hi - lo);
    const active = t > 0.0005;
    this.plane.normal.copy(AXES[axis]).multiplyScalar(-sign);
    this.plane.constant = active ? sign * at : 1e9;
    for (const p of this.parts) if (p.cap) p.cap.visible = active && p.mesh.visible;
    this.requestRender();
    return { at, active };
  }

  // ---- stress overlay

  /**
   * field: { url, limit } or null to switch the overlay off.
   * Resolves with { peak, top, hasLimit }.  Rejects (code 'mismatch') when the field does not
   * have exactly one value per vertex of the body: a wrong picture is worse than none.
   */
  async showStress(field) {
    if (!field) {
      this.uniforms.uOverlay.value = 0;
      this.requestRender();
      return null;
    }
    const body = this.body;
    if (!body) throw new Error('There is no model to colour.');
    let values = this.fields.get(field.url);
    if (!values) {
      const buf = await fileBytes(field.url);
      if (buf.byteLength % 4 !== 0 || buf.byteLength / 4 !== body.count) {
        const err = new Error(`The stress file has ${Math.floor(buf.byteLength / 4)} values but the model has ${body.count} points.`);
        err.code = 'mismatch';
        throw err;
      }
      values = new Float32Array(buf);
      this.fields.set(field.url, values);
    }
    if (this.disposed || this.body !== body) return null;
    const attr = body.geometry.getAttribute('stress');
    const out = attr.array;
    const map = body.map;
    let peak = 0;
    for (let k = 0; k < out.length; k++) {
      let v = values[map ? map[k] : k];
      if (!(v > 0)) v = 0;
      out[k] = v;
      if (v > peak) peak = v;
    }
    attr.needsUpdate = true;
    const hasLimit = typeof field.limit === 'number' && field.limit > 0;
    const top = hasLimit ? field.limit : (peak || 1);
    this.uniforms.uScale.value = 1 / top;
    this.uniforms.uOverlay.value = 1;
    this.requestRender();
    return { peak, top, hasLimit };
  }

  // ---- misc

  setPartsVisible(on) {
    for (const p of this.parts) if (!p.isBody) p.mesh.visible = on;
    this.requestRender();
  }

  /** Re-read the design tokens (light / dark switched). */
  applyTheme() {
    this.colors = readColors();
    this.renderer.setClearColor(this.colors.paper, 1);
    this.uniforms.uBands.value = this.colors.bands;
    this.ground.material.color.copy(this.colors.ink);
    for (const p of this.parts) {
      p.mesh.material.color.copy(p.isBody ? this.colors.model : this.colors.part);
      if (p.cap) p.cap.material.color.copy(this.colors.cut);
    }
    this.requestRender();
  }

  requestRender() {
    if (this._raf || this.disposed) return;
    this._raf = requestAnimationFrame(() => this._draw());
  }

  _draw() {
    this._raf = 0;
    if (this.disposed) return;
    aimRig(this.rig, this.camera, this.controls.target, this.radius);
    this.ground.visible = Boolean(this.box) && this.camera.position.z > this.groundZ + 1;
    this.renderer.render(this.scene, this.camera);
    if (this.onRender) this.onRender();
  }

  _resize() {
    if (this.disposed) return;
    const w = Math.max(1, Math.round(this.host.clientWidth));
    const h = Math.max(1, Math.round(this.host.clientHeight));
    if (w === this._w && h === this._h) return;
    this._w = w; this._h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.box && !this.userMoved) this.setView(this.viewName, false);
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    this._draw();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._stopTween();
    if (this._raf) cancelAnimationFrame(this._raf);
    this._observer.disconnect();
    this.controls.dispose();
    this._clearModel();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.renderer.dispose();
    try { this.renderer.forceContextLoss(); } catch (e) { /* already gone */ }
    this.canvas.remove();
  }
}

// ---------------------------------------------------------------- still pictures for the cards

let kit = null;
const stills = new Map();     // what was drawn already, so going back to a page is instant
const STILLS_KEPT = 36;

function thumbKit() {
  if (kit) return kit;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 4 / 3, 1, 4000);
  camera.up.copy(UP);
  kit = { canvas, renderer, scene, camera, rig: makeRig(scene) };
  return kit;
}

function paint(target, source, w, h) {
  target.width = w;
  target.height = h;
  const ctx = target.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0);
}

/**
 * Draw one still of a model's printed part onto a plain 2D canvas, using one shared WebGL context
 * for all cards (browsers only allow a handful). The background stays transparent so it sits on the
 * paper. Boards and other context parts are left out: they are the same on every candidate.
 */
export async function renderThumb(url, target, opts) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(target.clientWidth * ratio);
  const h = Math.round(target.clientHeight * ratio);
  if (w < 2 || h < 2) throw new Error('The picture has no size yet.');
  const view = opts && VIEWS[opts.view] ? opts.view : 'under';
  const key = [url, view, w, h, tokenColor('--paper'), tokenColor('--model')].join('|');
  const kept = stills.get(key);
  if (kept) { paint(target, kept, w, h); return; }

  const k = thumbKit();
  const parts = (await loadParts(url, true));
  const shown = parts.filter((p) => p.isBody);
  const colors = readColors();
  const meshes = [];
  try {
    for (const p of shown) {
      const mesh = new THREE.Mesh(p.geometry, bodyMaterial(colors.model, null, null));
      k.scene.add(mesh);
      meshes.push(mesh);
    }
    const box = new THREE.Box3();
    for (const p of shown) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    k.renderer.setSize(w, h, false);
    k.camera.aspect = w / h;
    k.camera.near = Math.max(0.5, radius / 60);
    k.camera.far = radius * 40;
    k.camera.updateProjectionMatrix();
    const dir = new THREE.Vector3().fromArray(VIEWS[view]).normalize();
    const fit = frame(k.camera, samplePoints(shown), box.getCenter(new THREE.Vector3()), dir, 1.08, true);
    k.camera.position.copy(fit.target).addScaledVector(dir, fit.distance);
    k.camera.lookAt(fit.target);
    aimRig(k.rig, k.camera, fit.target, radius);
    k.renderer.render(k.scene, k.camera);
    paint(target, k.canvas, w, h);

    const copy = document.createElement('canvas');
    paint(copy, k.canvas, w, h);
    stills.set(key, copy);
    if (stills.size > STILLS_KEPT) stills.delete(stills.keys().next().value);
  } finally {
    for (const mesh of meshes) {
      k.scene.remove(mesh);
      mesh.material.dispose();
    }
    for (const p of parts) p.geometry.dispose();
  }
}

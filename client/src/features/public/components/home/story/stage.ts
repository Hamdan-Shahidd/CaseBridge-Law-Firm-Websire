/**
 * The home page's story, in three dimensions: a navy case file with the gold emblem on a desk.
 * As the reader scrolls (progress 0 to 1) the file turns to face them, opens, lifts a calendar
 * sheet, sends its pages spiralling up to be read, stands them in a timeline wall strung with
 * gold beads, lifts one sheet with a rust tag for a moved hearing, then gathers everything back
 * and seals the closed file in gold wax.
 *
 * Loaded only when the story is near (see Journey.tsx), so three.js never weighs on the first
 * page. Everything is drawn in code: no models or image files.
 */
import * as THREE from 'three';
import { EMBLEM_KEYSTONE, EMBLEM_STROKES } from '@/components/brand/emblem-paths';

export interface StoryStage {
  /** Where the reader is, from 0 to 1. The scene eases toward it. */
  setProgress(progress: number): void;
  /** Which side the words are on, so the scene can make room: -1 left, 1 right, 0 none. */
  setSide(side: number): void;
  /** Start or stop drawing, for when the story scrolls into or out of view. */
  play(): void;
  pause(): void;
  resize(): void;
  dispose(): void;
}

const PAGES = 24;
const PAGE_W = 2.1;
const PAGE_D = 2.8;
const LIFTED = Math.round(PAGES * 0.62);

// ---------------------------------------------------------------- timing helpers

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** How far through the window [from, to] the progress is, eased. */
const phase = (p: number, from: number, to: number) => smooth(clamp01((p - from) / (to - from)));
const backOut = (t: number) => {
  const c = 1.6;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

interface Pose {
  p: THREE.Vector3;
  r: THREE.Euler;
  s: number;
}
const pose = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1): Pose => ({
  p: new THREE.Vector3(x, y, z),
  r: new THREE.Euler(rx, ry, rz),
  s,
});
function mix(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return {
    p: a.p.clone().lerp(b.p, t),
    r: new THREE.Euler(
      a.r.x + (b.r.x - a.r.x) * t,
      a.r.y + (b.r.y - a.r.y) * t,
      a.r.z + (b.r.z - a.r.z) * t,
    ),
    s: a.s + (b.s - a.s) * t,
  };
}

// ---------------------------------------------------------------- textures, drawn in a canvas

function canvasTexture(
  width: number,
  height: number,
  draw: (g: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (g) draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function drawEmblem(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colour: string,
) {
  g.save();
  g.translate(x - (size * 40) / 47 / 2, y - size / 2);
  g.scale(size / 47, size / 47);
  g.strokeStyle = colour;
  g.fillStyle = colour;
  g.lineWidth = 1.6;
  for (const d of EMBLEM_STROKES) g.stroke(new Path2D(d));
  g.fill(new Path2D(EMBLEM_KEYSTONE));
  g.restore();
}

/** A sheet of paper: a heading bar, ruled lines of text, and sometimes a dated margin note. */
function pageTexture(seed: number, ink: string): THREE.CanvasTexture {
  return canvasTexture(420, 560, (g) => {
    g.fillStyle = '#f8f2e4';
    g.fillRect(0, 0, 420, 560);
    // A faint fibre texture, so it reads as paper and not as plastic.
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(120,100,60,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 420, Math.random() * 560, 1.4, 1.4);
    }
    g.fillStyle = ink;
    g.globalAlpha = 0.85;
    g.fillRect(40, 46, 150 + (seed % 4) * 30, 14);
    g.globalAlpha = 0.28;
    let y = 96;
    while (y < 500) {
      const short = (y + seed * 7) % 5 === 0;
      g.fillRect(40, y, short ? 180 + (seed % 3) * 30 : 330 - ((y * seed) % 40), 6);
      y += short ? 30 : 18;
    }
    if (seed % 3 === 0) {
      g.globalAlpha = 0.9;
      g.fillStyle = '#b08a43';
      g.fillRect(300, 40, 80, 24);
    }
    g.globalAlpha = 1;
  });
}

/** The calendar sheet: a month of days with one consultation slot picked out in gold. */
function calendarTexture(ink: string): THREE.CanvasTexture {
  return canvasTexture(420, 560, (g) => {
    g.fillStyle = '#f8f2e4';
    g.fillRect(0, 0, 420, 560);
    g.fillStyle = ink;
    g.fillRect(40, 46, 200, 16);
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 7; col++) {
        const x = 40 + col * 49;
        const y = 110 + row * 60;
        const picked = row === 2 && col === 1;
        g.fillStyle = picked ? '#b08a43' : 'rgba(22,33,58,0.08)';
        g.fillRect(x, y, 41, 50);
      }
    }
    g.fillStyle = ink;
    g.globalAlpha = 0.3;
    for (let i = 0; i < 3; i++) g.fillRect(40, 440 + i * 22, 300 - i * 60, 7);
    g.globalAlpha = 1;
  });
}

/** The file's cover: navy board, a gold rule inset from the edge, the emblem and the name. */
function coverTexture(navy: string, gold: string): THREE.CanvasTexture {
  return canvasTexture(460, 600, (g) => {
    g.fillStyle = navy;
    g.fillRect(0, 0, 460, 600);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
      g.fillRect(Math.random() * 460, Math.random() * 600, 2, 2);
    }
    g.strokeStyle = gold;
    g.lineWidth = 3;
    g.strokeRect(26, 26, 408, 548);
    g.lineWidth = 1;
    g.strokeRect(36, 36, 388, 528);
    drawEmblem(g, 230, 250, 150, gold);
    g.fillStyle = gold;
    g.font = '600 34px "Fraunces Variable", Georgia, serif';
    g.textAlign = 'center';
    g.fillText('CASEBRIDGE', 230, 400);
    g.fillRect(170, 424, 120, 2);
  });
}

/** The face of the wax seal: gold, darker at the rim, with the emblem pressed into it. */
function sealTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const glow = g.createRadialGradient(110, 100, 10, 128, 128, 128);
    glow.addColorStop(0, '#f0cf86');
    glow.addColorStop(0.6, '#c99a45');
    glow.addColorStop(1, '#8a6224');
    g.fillStyle = glow;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(90,60,20,0.55)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(128, 128, 98, 0, Math.PI * 2);
    g.stroke();
    drawEmblem(g, 128, 128, 120, 'rgba(90,60,20,0.75)');
  });
}

// ---------------------------------------------------------------- the stage

export function createStoryStage(canvas: HTMLCanvasElement): StoryStage {
  const css = getComputedStyle(canvas);
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const navy = '#14284b';
  const gold = '#d2ae68';
  const ink = '#16213a';
  const rust = token('--signal', '#d0663a');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

  // Light: a warm key from the upper right, a cool sky fill, a faint rim from behind.
  scene.add(new THREE.HemisphereLight('#fff1dc', '#0b1322', 1.1));
  const key = new THREE.DirectionalLight('#ffe2b8', 2.6);
  key.position.set(5, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -9;
  key.shadow.camera.right = 9;
  key.shadow.camera.top = 9;
  key.shadow.camera.bottom = -9;
  key.shadow.radius = 6;
  key.shadow.bias = -0.0008;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9fb8e0', 0.9);
  rim.position.set(-6, 4, -6);
  scene.add(rim);

  // The desk: it only catches shadows, so the section's own navy shows through.
  const desk = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShadowMaterial({ opacity: 0.35 }),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.receiveShadow = true;
  scene.add(desk);

  const root = new THREE.Group();
  scene.add(root);

  // The file: a back board, the pages, and a front cover hinged on its left edge.
  const board = new THREE.MeshStandardMaterial({ color: navy, roughness: 0.62, metalness: 0.05 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 3.0), board);
  back.position.y = 0.025;
  back.castShadow = true;
  back.receiveShadow = true;
  root.add(back);

  const coverFace = new THREE.MeshStandardMaterial({
    map: coverTexture(navy, gold),
    roughness: 0.55,
    metalness: 0.08,
  });
  const cover = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 3.0), [
    board,
    board,
    coverFace,
    board,
    board,
    board,
  ]);
  cover.position.x = 1.15;
  cover.castShadow = true;
  const hinge = new THREE.Group();
  hinge.position.set(-1.15, 0.05 + PAGES * 0.016 + 0.03, 0);
  hinge.add(cover);
  root.add(hinge);

  const paperEdge = new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.9 });
  const faces = Array.from({ length: 6 }, (_, seed) => pageTexture(seed + 1, ink));
  const pages = Array.from({ length: PAGES }, (_, i) => {
    const map = i === PAGES - 1 ? calendarTexture(ink) : faces[i % faces.length];
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.85 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W, 0.012, PAGE_D), [
      paperEdge,
      paperEdge,
      face,
      paperEdge,
      paperEdge,
      paperEdge,
    ]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  });

  // The rust tag that marks the moved hearing, on the lifted sheet's corner.
  const tag = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.02, 0.32),
    new THREE.MeshStandardMaterial({ color: rust, roughness: 0.5 }),
  );
  tag.position.set(0.62, 0.02, -1.05);
  pages[LIFTED]?.add(tag);

  // The thread under the timeline wall, with a gold bead for each sheet.
  const goldMetal = new THREE.MeshStandardMaterial({
    color: '#d2ae68',
    metalness: 0.85,
    roughness: 0.3,
  });
  const wallX = (i: number) => (i - (PAGES - 1) / 2) * 0.66;
  const thread = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, PAGES * 0.66, 8),
    goldMetal,
  );
  thread.rotation.z = Math.PI / 2;
  thread.position.set(0, 0.08, 0.75);
  root.add(thread);
  const beads = Array.from({ length: PAGES }, (_, i) => {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), goldMetal);
    bead.position.set(wallX(i), 0.08, 0.75);
    bead.castShadow = true;
    root.add(bead);
    return bead;
  });

  // The wax seal: a gold disc with a softly irregular rim and the emblem on its face.
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.1, 48), [
    new THREE.MeshStandardMaterial({ color: '#a77a31', metalness: 0.7, roughness: 0.38 }),
    new THREE.MeshStandardMaterial({ map: sealTexture(), metalness: 0.75, roughness: 0.32 }),
    new THREE.MeshStandardMaterial({ color: '#8a6224', metalness: 0.7, roughness: 0.4 }),
  ]);
  seal.castShadow = true;
  scene.add(seal);

  // ---------------------------------------------------------------- poses

  const stackY = (i: number) => 0.06 + i * 0.016;
  const jitter = (i: number) => Math.sin(i * 12.9898) * 0.5;
  const stackPose = (i: number) =>
    pose(jitter(i) * 0.05, stackY(i), jitter(i + 3) * 0.04, 0, jitter(i + 7) * 0.03, 0);

  const spiralPose = (i: number, p: number) => {
    const turn = (p - 0.4) * 9;
    const angle = (i / PAGES) * Math.PI * 3.2 + turn;
    const radius = 1.4 + (i % 3) * 0.12;
    return pose(
      Math.cos(angle) * radius,
      0.55 + i * 0.07,
      Math.sin(angle) * radius * 0.8,
      0.42,
      -angle + Math.PI / 2,
      Math.sin(i) * 0.15,
    );
  };

  const wallPose = (i: number) =>
    pose(
      wallX(i),
      0.95,
      -0.3 + Math.sin(i * 0.8) * 0.16,
      Math.PI / 2 - 0.1,
      (i - PAGES / 2) * 0.012,
      0,
      0.62,
    );

  const liftPose = () => pose(wallX(LIFTED), 1.45, 2.3, Math.PI / 2 - 0.05, -0.2, 0.02, 0.95);

  const calendarPose = () => pose(0.35, 1.7, 0.95, 0.95, -0.1, 0.05, 1.05);

  // Where the camera stands and looks, at points along the story.
  const shots: { at: number; from: THREE.Vector3; to: THREE.Vector3 }[] = [
    { at: 0, from: new THREE.Vector3(0, 5.4, 7.6), to: new THREE.Vector3(0, 0.4, 0) },
    { at: 0.18, from: new THREE.Vector3(0, 6.6, 3.6), to: new THREE.Vector3(0, 0, 0.3) },
    { at: 0.33, from: new THREE.Vector3(1.4, 4.6, 5.6), to: new THREE.Vector3(0, 0.9, 0) },
    { at: 0.47, from: new THREE.Vector3(0, 6.4, 10.4), to: new THREE.Vector3(0, 1.4, 0) },
    { at: 0.57, from: new THREE.Vector3(-4.2, 2.9, 10.5), to: new THREE.Vector3(-4.2, 2.1, 0) },
    { at: 0.68, from: new THREE.Vector3(4.2, 2.9, 10.5), to: new THREE.Vector3(4.2, 2.1, 0) },
    {
      at: 0.77,
      from: new THREE.Vector3(wallX(LIFTED) - 0.4, 2.9, 8.6),
      to: new THREE.Vector3(wallX(LIFTED), 2.2, 0),
    },
    { at: 0.92, from: new THREE.Vector3(0, 6.4, 5), to: new THREE.Vector3(0, 0.3, 0) },
    { at: 1, from: new THREE.Vector3(0, 5.6, 6.2), to: new THREE.Vector3(0, 0.3, 0) },
  ];

  function shot(p: number) {
    let i = 0;
    while (i < shots.length - 2 && p > (shots[i + 1]?.at ?? 1)) i++;
    const a = shots[i];
    const b = shots[i + 1] ?? a;
    if (!a || !b) return { from: new THREE.Vector3(), to: new THREE.Vector3() };
    const t = smooth(clamp01((p - a.at) / Math.max(0.0001, b.at - a.at)));
    return { from: a.from.clone().lerp(b.from, t), to: a.to.clone().lerp(b.to, t) };
  }

  // ---------------------------------------------------------------- one frame

  let target = 0;
  let current = 0;
  let side = 0;
  let sideNow = 0;
  let narrow = false;
  let frame = 0;
  let running = true;
  const started = performance.now();

  function compose(p: number, time: number) {
    const open = phase(p, 0.27, 0.35) - phase(p, 0.86, 0.93);
    hinge.rotation.z = open * Math.PI * 0.94;

    const toWall = phase(p, 0.53, 0.61);
    const home = phase(p, 0.84, 0.92);

    pages.forEach((page, i) => {
      const lag = i * 0.0035;
      let now = stackPose(i);
      if (i === PAGES - 1) {
        const lift = phase(p, 0.29, 0.34) - phase(p, 0.38, 0.41);
        now = mix(now, calendarPose(), lift);
      }
      now = mix(now, spiralPose(i, p), phase(p, 0.39 + lag, 0.47 + lag));
      now = mix(now, wallPose(i), phase(p, 0.53 + lag * 0.4, 0.6 + lag * 0.4));
      if (i === LIFTED) {
        const lift = phase(p, 0.7, 0.75) - phase(p, 0.81, 0.85);
        now = mix(now, liftPose(), lift);
      }
      now = mix(now, stackPose(i), phase(p, 0.84 + lag * 0.6, 0.91 + lag * 0.6));
      // A breath of air while the pages are aloft.
      const aloft = phase(p, 0.39, 0.47) * (1 - home);
      page.position.copy(now.p);
      page.position.y += Math.sin(time * 1.3 + i) * 0.03 * aloft;
      page.rotation.copy(now.r);
      page.scale.setScalar(now.s);
    });

    const tagShown = phase(p, 0.72, 0.76) * (1 - phase(p, 0.82, 0.85));
    tag.scale.setScalar(Math.max(0.001, tagShown));

    beads.forEach((bead, i) => {
      const shown = phase(p, 0.55 + i * 0.002, 0.6 + i * 0.002) * (1 - phase(p, 0.82, 0.86));
      bead.scale.setScalar(Math.max(0.001, shown));
    });
    thread.scale.y = Math.max(0.001, toWall * (1 - phase(p, 0.82, 0.86)));

    const sealDrop = phase(p, 0.92, 0.985);
    const coverTop = hinge.position.y + 0.06;
    seal.visible = sealDrop > 0;
    seal.position.set(0.15, coverTop + (1 - backOut(sealDrop)) * 3.2, 0.1);
    seal.rotation.set(0, sealDrop * 0.6, 0);

    // The file turns to face the reader, and sways gently when nothing else is moving.
    const settle = phase(p, 0.06, 0.2);
    root.rotation.y = (0.6 + Math.sin(time * 0.35) * 0.06) * (1 - settle) + home * 0.18;

    const { from, to } = shot(p);
    // Make room for the words: look a little to their side, so the file sits opposite them.
    sideNow += (side - sideNow) * 0.06;
    const room = narrow ? 0 : sideNow * 1.25 * (1 - toWall * (1 - home));
    const lift = narrow ? 1.45 : 1;
    camera.position.copy(to.clone().add(from.clone().sub(to).multiplyScalar(lift)));
    camera.position.x += room;
    camera.lookAt(to.x + room, to.y + (narrow ? -0.6 : 0), to.z);
  }

  function tick() {
    frame = 0;
    if (!running) return;
    current += (target - current) * 0.09;
    compose(current, (performance.now() - started) / 1000);
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    renderer.setSize(box.width, box.height, false);
    camera.aspect = box.width / box.height;
    narrow = camera.aspect < 0.9;
    camera.fov = narrow ? 42 : 34;
    camera.updateProjectionMatrix();
  }

  resize();
  frame = requestAnimationFrame(tick);

  return {
    setProgress(progress) {
      target = clamp01(progress);
    },
    setSide(value) {
      side = value;
    },
    play() {
      if (running) return;
      running = true;
      if (!frame) frame = requestAnimationFrame(tick);
    },
    pause() {
      running = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    },
    resize,
    dispose() {
      running = false;
      if (frame) cancelAnimationFrame(frame);
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
        mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) material.map?.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}

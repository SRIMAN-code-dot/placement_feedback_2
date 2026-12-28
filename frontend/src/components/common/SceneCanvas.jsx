import { useEffect, useRef } from 'react';
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Group,
  Mesh,
  BoxGeometry,
  MeshStandardMaterial,
  CanvasTexture,
  SRGBColorSpace,
  IcosahedronGeometry,
  TorusGeometry,
  SphereGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
  AmbientLight,
  DirectionalLight,
  PointLight,
  EdgesGeometry,
  LineSegments,
  LineBasicMaterial,
  AdditiveBlending,
  MeshBasicMaterial,
} from 'three';

const PAGE_COLORS = ['#2563eb', '#0d9488', '#d97706', '#7c3aed', '#c82333', '#0284c7', '#059669'];

function pageTexture(accent, seed) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 340;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 340);

  g.fillStyle = accent;
  g.fillRect(0, 0, 256, 8);
  g.fillStyle = '#f1f5f9';
  g.fillRect(0, 8, 256, 44);
  g.fillStyle = '#1e293b';
  g.fillRect(18, 24, 108, 10);
  g.beginPath();
  g.arc(226, 29, 11, 0, Math.PI * 2);
  g.fillStyle = accent;
  g.fill();
  g.beginPath();
  g.arc(226, 29, 5, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();

  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const pillColors = ['#2563eb', '#0d9488', '#d97706', '#c82333', '#7c3aed'];

  g.fillStyle = '#0f172a';
  g.fillRect(18, 66, 130 + rnd() * 65, 11);
  let px = 18;
  for (let i = 0; i < 3; i++) {
    const pw = 42 + Math.floor(rnd() * 24);
    const pc = pillColors[(seed + i) % pillColors.length];
    g.fillStyle = `${pc}26`;
    g.fillRect(px, 86, pw, 14);
    g.fillStyle = pc;
    g.fillRect(px + 6, 91, pw - 12, 4);
    px += pw + 8;
  }

  g.fillStyle = '#f8fafc';
  g.fillRect(18, 112, 220, 52);
  g.fillStyle = accent;
  g.fillRect(18, 112, 5, 52);
  if (seed % 2 === 0) {
    for (let b = 0; b < 5; b++) {
      const bh = 14 + Math.floor(rnd() * 26);
      g.fillStyle = pillColors[(seed + b) % pillColors.length];
      g.fillRect(36 + b * 24, 156 - bh, 14, bh);
    }
    g.fillStyle = '#64748b';
    g.fillRect(166, 124, 58, 6);
    g.fillStyle = '#94a3b8';
    g.fillRect(166, 136, 46, 5);
    g.fillStyle = '#cbd5e1';
    g.fillRect(166, 147, 52, 5);
  } else {
    g.fillStyle = '#334155';
    g.fillRect(32, 122, 135, 7);
    g.fillStyle = '#94a3b8';
    g.fillRect(32, 135, 180, 5);
    g.fillStyle = '#e2e8f0';
    g.fillRect(32, 148, 180, 7);
    g.fillStyle = accent;
    g.fillRect(32, 148, 85 + rnd() * 75, 7);
  }

  for (let y = 178; y < 322; y += 16) {
    const w = 135 + rnd() * 85;
    if (y === 178 || y === 258) {
      g.fillStyle = '#1e293b';
      g.fillRect(18, y, 90 + rnd() * 50, 8);
    } else if (rnd() > 0.55) {
      g.fillStyle = pillColors[(seed + Math.floor(y)) % pillColors.length];
      g.fillRect(18, y + 1, 6, 6);
      g.fillStyle = '#64748b';
      g.fillRect(30, y + 1, Math.min(w, 206), 6);
    } else {
      g.fillStyle = y % 32 === 0 ? '#94a3b8' : '#cbd5e1';
      g.fillRect(18, y + 1, Math.min(w, 218), 6);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function mountScene(canvas, variant = 'hero') {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0.4, 10.5);

  scene.add(new AmbientLight(0xffffff, 1.35));
  const key = new DirectionalLight(0xffffff, 1.45);
  key.position.set(4, 6, 6);
  scene.add(key);
  const blue = new PointLight(0x8fb0ff, 18, 20);
  blue.position.set(-5, -2, 4);
  scene.add(blue);

  const root = new Group();
  scene.add(root);
  const tilt = new Group();
  root.add(tilt);

  const pages = [];
  const N = 7;
  const geo = new BoxGeometry(1.5, 2.0, 0.05);
  const edge = new MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7, metalness: 0.0 });
  for (let i = 0; i < N; i++) {
    const tex = pageTexture(PAGE_COLORS[i % PAGE_COLORS.length], i + 1);
    const face = new MeshStandardMaterial({
      map: tex,
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 0.06,
      roughness: 0.65,
      metalness: 0.0,
    });
    const m = new Mesh(geo, [edge, edge, edge, edge, face, face]);
    const a = (i / N) * Math.PI * 2;
    m.userData = { a, r: 2.9, phase: i * 1.3 };
    m.position.set(Math.sin(a) * 2.9, 0, Math.cos(a) * 2.9);
    m.rotation.y = a;
    pages.push(m);
    tilt.add(m);
  }

  const core = new Mesh(
    new IcosahedronGeometry(0.95, 1),
    new MeshStandardMaterial({
      color: '#c82333',
      emissive: '#000000',
      emissiveIntensity: 0,
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
    })
  );
  tilt.add(core);
  const wire = new LineSegments(
    new EdgesGeometry(new IcosahedronGeometry(1.45, 1)),
    new LineBasicMaterial({ color: '#c4d6ff', transparent: true, opacity: 0.4 })
  );
  tilt.add(wire);

  const ring1 = new Mesh(new TorusGeometry(4.0, 0.012, 8, 160), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3 }));
  ring1.rotation.x = Math.PI / 2.35;
  const ring2 = new Mesh(new TorusGeometry(4.6, 0.01, 8, 160), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.26 }));
  ring2.rotation.set(Math.PI / 2.9, 0.5, 0);
  const ring3 = new Mesh(new TorusGeometry(2.15, 0.009, 8, 120), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.24 }));
  ring3.rotation.set(Math.PI / 2.1, -0.45, 0);
  const ring4 = new Mesh(new TorusGeometry(5.1, 0.013, 8, 180), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32 }));
  ring4.rotation.set(-0.22, 0.85, 0);
  tilt.add(ring1, ring2, ring3, ring4);

  const sats = [];
  const orbits = [
    { ring: ring1, r: 4.0, count: 8, baseSpeed: 0.22 },
    { ring: ring2, r: 4.6, count: 8, baseSpeed: 0.18 },
    { ring: ring3, r: 2.15, count: 6, baseSpeed: 0.34 },
    { ring: ring4, r: 5.1, count: 8, baseSpeed: 0.15 },
  ];
  for (const orbit of orbits) {
    for (let i = 0; i < orbit.count; i++) {
      const isWhite = i % 4 !== 0;
      const radius = isWhite ? 0.075 + (i % 3) * 0.025 : 0.07 + (i % 2) * 0.02;
      const color = isWhite ? '#ffffff' : '#c82333';
      const s = new Mesh(new SphereGeometry(radius, 16, 16), new MeshBasicMaterial({ color }));
      s.userData = {
        ring: orbit.ring,
        r: orbit.r,
        t: (i / orbit.count) * Math.PI * 2 + orbit.r * 0.35,
        speed: orbit.baseSpeed + (i % 3) * 0.035,
      };
      tilt.add(s);
      sats.push(s);
    }
  }

  const COUNT = 520;
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const r = 5 + Math.random() * 9;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th) * 0.7;
    pos[i * 3 + 2] = r * Math.cos(ph) - 2;
  }
  const dg = new BufferGeometry();
  dg.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const dust = new Points(
    dg,
    new PointsMaterial({
      color: '#dbe6ff',
      size: 0.045,
      transparent: true,
      opacity: 0.75,
      blending: AdditiveBlending,
      depthWrite: false,
    })
  );
  scene.add(dust);

  function layout() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (variant === 'login') {
      const wide = w > 900;
      root.position.set(wide ? -2.75 : 0, wide ? -0.18 : 1.7, 0);
      root.scale.setScalar(wide ? 0.85 : 0.68);
      camera.position.z = wide ? 11.8 : 11.4;
    } else {
      const narrow = w < 560;
      root.position.set(narrow ? 0 : 0.45, 0, 0);
      root.scale.setScalar(narrow ? 0.68 : 0.86);
      camera.position.z = narrow ? 10.8 : 10.4;
    }
    camera.updateProjectionMatrix();
  }
  layout();
  const ro = new ResizeObserver(layout);
  ro.observe(canvas);

  const TAU = Math.PI * 2;
  const wrapAngle = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  const target = { x: 0, y: 0 };
  const cur = { x: 0, y: 0 };
  let dragging = false;
  let dragId = null;
  let lastX = 0;
  let lastY = 0;
  let spinY = 0;
  let dragX = 0;
  let dragY = 0;
  let velX = 0;
  let velY = 0;
  let releaseAge = 99;
  canvas.style.touchAction = 'none';

  const onDown = (e) => {
    if (e.button !== 0) return;
    dragging = true;
    dragId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    velX = 0;
    velY = 0;
    releaseAge = 0;
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  };
  const onMove = (e) => {
    target.x = (e.clientX / window.innerWidth - 0.5) * 2;
    target.y = (e.clientY / window.innerHeight - 0.5) * 2;
    if (dragging && e.pointerId === dragId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      velY = dx * 0.0085;
      velX = dy * 0.0085;
      dragY += velY;
      dragX += velX;
    }
  };
  const onUp = (e) => {
    if (!dragging || e.pointerId !== dragId) return;
    dragging = false;
    dragId = null;
    releaseAge = 0;
    dragX = wrapAngle(dragX);
    dragY = wrapAngle(dragY);
    canvas.classList.remove('dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  let disposed = false;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 });
  io.observe(canvas);

  const tmpAxis = { x: 0, y: 0, z: 0 };
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;

    cur.x += (target.x - cur.x) * 0.045;
    cur.y += (target.y - cur.y) * 0.045;
    spinY += dt * 0.22;
    if (!dragging) {
      releaseAge += dt;
      const coast = Math.pow(0.06, dt);
      dragX = wrapAngle(dragX + velX);
      dragY = wrapAngle(dragY + velY);
      velX *= coast;
      velY *= coast;
      if (releaseAge > 0.45) {
        const settle = 1 - Math.exp(-dt * 2.2);
        dragX += (0 - dragX) * settle;
        dragY += (0 - dragY) * settle;
        if (Math.abs(dragX) < 0.0005) dragX = 0;
        if (Math.abs(dragY) < 0.0005) dragY = 0;
      }
    }
    tilt.rotation.y = spinY + dragY;
    tilt.rotation.x = 0.22 + dragX + cur.y * 0.22;
    root.rotation.y = cur.x * 0.35;
    root.rotation.z = -cur.x * 0.05;

    core.rotation.x += dt * 0.5;
    core.rotation.y += dt * 0.7;
    core.scale.setScalar(1 + Math.sin(t * 1.6) * 0.04);
    wire.rotation.x -= dt * 0.18;
    wire.rotation.y += dt * 0.25;

    for (const p of pages) {
      p.position.y = Math.sin(t * 0.9 + p.userData.phase) * 0.22;
      p.rotation.z = Math.sin(t * 0.6 + p.userData.phase) * 0.05;
    }
    ring1.rotation.y += dt * 0.16;
    ring1.rotation.x += dt * 0.04;
    ring2.rotation.y -= dt * 0.13;
    ring2.rotation.x -= dt * 0.06;
    ring3.rotation.y += dt * 0.24;
    ring3.rotation.x += dt * 0.09;
    ring4.rotation.y -= dt * 0.14;
    ring4.rotation.x += dt * 0.07;
    for (const s of sats) {
      s.userData.t += dt * s.userData.speed;
      const a = s.userData.t;
      const r = s.userData.r;
      const ringRef = s.userData.ring;
      tmpAxis.x = Math.cos(a) * r;
      tmpAxis.y = Math.sin(a) * r;
      tmpAxis.z = 0;
      s.position.set(tmpAxis.x, tmpAxis.y, 0).applyEuler(ringRef.rotation);
    }
    dust.rotation.y += dt * 0.012;
    renderer.render(scene, camera);
  }
  if (reduce) {
    tilt.rotation.set(0.22, 0.6, 0);
    renderer.render(scene, camera);
  } else {
    raf = requestAnimationFrame(frame);
  }

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    });
    renderer.dispose();
  };
}

export function SceneCanvas({ variant = 'hero' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    return mountScene(canvasRef.current, variant);
  }, [variant]);

  return <canvas ref={canvasRef} className="scene" aria-hidden="true" />;
}

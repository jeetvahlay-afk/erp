import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const RAINBOW_THEMES = [
  { name: 'Sky', orb: '#bae6fd', core: '#38bdf8', light1: '#67e8f9', light2: '#818cf8', bgTop: '#0c4a6e', bgMid: '#0284c7', bgBot: '#7dd3fc' },
  { name: 'Violet', orb: '#ddd6fe', core: '#8b5cf6', light1: '#c4b5fd', light2: '#ec4899', bgTop: '#2e1065', bgMid: '#6d28d9', bgBot: '#c4b5fd' },
  { name: 'Rose', orb: '#fbcfe8', core: '#ec4899', light1: '#f9a8d4', light2: '#f43f5e', bgTop: '#500724', bgMid: '#be185d', bgBot: '#fbcfe8' },
  { name: 'Ruby', orb: '#fecaca', core: '#ef4444', light1: '#fca5a5', light2: '#f97316', bgTop: '#450a0a', bgMid: '#b91c1c', bgBot: '#fca5a5' },
  { name: 'Sunset', orb: '#fed7aa', core: '#f97316', light1: '#fdba74', light2: '#eab308', bgTop: '#431407', bgMid: '#c2410c', bgBot: '#fdba74' },
  { name: 'Gold', orb: '#fef08a', core: '#eab308', light1: '#fde047', light2: '#10b981', bgTop: '#422006', bgMid: '#a16207', bgBot: '#fde047' },
  { name: 'Emerald', orb: '#a7f3d0', core: '#10b981', light1: '#6ee7b7', light2: '#38bdf8', bgTop: '#022c22', bgMid: '#047857', bgBot: '#6ee7b7' },
];

const drawBackdrop = (canvas, theme) => {
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(0.52, theme.bgMid);
  grad.addColorStop(1, theme.bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
};

const SkyYeti3DScene = ({
  hidingEyes = false,
  peeking = false,
  hasError = false,
  errorTrigger = 0,
  onSwapSide,
}) => {
  const mountRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef({
    active: false,
    sx: 0,
    sy: 0,
    dx: 0,
    dy: 0,
    lastX: 0,
    lastY: 0,
    vx: 0,
    vy: 0,
    mood: 0,
  });
  const throwRef = useRef({
    flying: false,
    vx: 0,
    vy: 0,
    respawning: false,
    respawnScale: 1,
    rainbowIdx: 0,
    orbSide: 1, // 1 = right side, -1 = left side (swaps with login card!)
  });
  const stateRef = useRef({ hidingEyes, peeking, hasError });
  const onSwapRef = useRef(onSwapSide);
  const pulseRef = useRef(0);

  useEffect(() => {
    stateRef.current = { hidingEyes, peeking, hasError };
  }, [hidingEyes, peeking, hasError]);

  useEffect(() => {
    onSwapRef.current = onSwapSide;
  }, [onSwapSide]);

  useEffect(() => {
    if (errorTrigger) pulseRef.current = 1;
  }, [errorTrigger]);

  useEffect(() => {
    const onMove = (e) => {
      pointerRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
      const d = dragRef.current;
      if (d.active) {
        d.vx = e.clientX - d.lastX;
        d.vy = -(e.clientY - d.lastY);
        d.lastX = e.clientX;
        d.lastY = e.clientY;
        d.dx = Math.max(-1.6, Math.min(1.6, (e.clientX - d.sx) / 110));
        d.dy = Math.max(-1.6, Math.min(1.6, -(e.clientY - d.sy) / 110));
      }
    };
    const onUp = () => {
      const d = dragRef.current;
      if (!d.active) return;
      d.active = false;
      const stretchDist = Math.hypot(d.dx, d.dy);
      const flingSpeed = Math.hypot(d.vx, d.vy);
      if (stretchDist > 0.6 || flingSpeed > 12) {
        const dirX = Math.abs(d.vx) > 2 ? d.vx * 0.028 : d.dx * 0.36;
        const dirY = Math.abs(d.vy) > 2 ? d.vy * 0.028 : d.dy * 0.36;
        throwRef.current.flying = true;
        throwRef.current.vx = dirX || throwRef.current.orbSide * 0.34;
        throwRef.current.vy = dirY || 0.22;
      }
      d.dx = 0;
      d.dy = 0;
      d.vx = 0;
      d.vy = 0;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = 32;
    bgCanvas.height = 512;
    drawBackdrop(bgCanvas, RAINBOW_THEMES[0]);
    const bgTex = new THREE.CanvasTexture(bgCanvas);
    bgTex.colorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = bgTex;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0, 7.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#ffffff', '#0c4a6e', 1.25));

    const light1 = new THREE.PointLight(RAINBOW_THEMES[0].light1, 28, 22);
    light1.position.set(3.8, 2.8, 3.8);
    scene.add(light1);

    const light2 = new THREE.PointLight(RAINBOW_THEMES[0].light2, 24, 22);
    light2.position.set(-2.8, -2.2, 3.4);
    scene.add(light2);

    const topLight = new THREE.DirectionalLight('#ffffff', 2.0);
    topLight.position.set(1.5, 5, 5);
    scene.add(topLight);

    const getHomeX = () => (window.innerWidth >= 768 ? 1.85 * throwRef.current.orbSide : 0);

    // Morphing 3D Liquid Glass Orb Character Root
    const orbGroup = new THREE.Group();
    orbGroup.position.set(getHomeX(), 0, 0);
    scene.add(orbGroup);

    const orbGeo = new THREE.IcosahedronGeometry(1.36, 48);
    const basePositions = new Float32Array(orbGeo.attributes.position.array);

    const orbMat = new THREE.MeshPhysicalMaterial({
      color: RAINBOW_THEMES[0].orb,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      iridescence: 1,
      iridescenceIOR: 1.38,
      iridescenceThicknessRange: [140, 520],
      sheen: 0.6,
      sheenColor: new THREE.Color(RAINBOW_THEMES[0].core),
    });

    const orb = new THREE.Mesh(orbGeo, orbMat);
    orbGroup.add(orb);

    // Glossy 3D Eyes + Eyebrows + Cheeks + Mouth + Tongue
    const faceGroup = new THREE.Group();
    faceGroup.position.set(0, 0.04, 1.42);
    orbGroup.add(faceGroup);

    const eyeMat = new THREE.MeshPhysicalMaterial({ color: '#071121', roughness: 0.05, clearcoat: 1 });
    const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    const makeEye = (ex) => {
      const eg = new THREE.Group();
      eg.position.set(ex, 0.14, 0);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 24), eyeMat);
      ball.scale.set(0.88, 1.15, 0.62);
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), shineMat);
      s1.position.set(-0.04, 0.065, 0.095);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), shineMat);
      s2.position.set(0.036, -0.045, 0.092);
      eg.add(ball, s1, s2);
      return eg;
    };

    const leftEye = makeEye(-0.36);
    const rightEye = makeEye(0.36);
    faceGroup.add(leftEye, rightEye);

    const browMat = new THREE.MeshStandardMaterial({ color: '#071121', roughness: 0.3 });
    const leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.18, 8, 12), browMat);
    leftBrow.position.set(-0.36, 0.4, 0.02);
    leftBrow.rotation.z = Math.PI / 2;
    const rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.18, 8, 12), browMat);
    rightBrow.position.set(0.36, 0.4, 0.02);
    rightBrow.rotation.z = Math.PI / 2;
    faceGroup.add(leftBrow, rightBrow);

    const cheekMat = new THREE.MeshStandardMaterial({
      color: '#f472b6',
      roughness: 0.5,
      transparent: true,
      opacity: 0.48,
    });
    [-0.56, 0.56].forEach((cx) => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), cheekMat);
      cheek.scale.set(1.25, 0.72, 0.35);
      cheek.position.set(cx, -0.06, -0.06);
      faceGroup.add(cheek);
    });

    const mouthCurve = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.032, 12, 24, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#071121', roughness: 0.25 }),
    );
    mouthCurve.position.set(0, -0.1, 0.02);
    mouthCurve.rotation.z = Math.PI;
    faceGroup.add(mouthCurve);

    const mouthO = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#071121', roughness: 0.25 }),
    );
    mouthO.scale.set(0.95, 1.32, 0.55);
    mouthO.position.set(0, -0.15, 0.02);
    mouthO.visible = false;
    faceGroup.add(mouthO);

    const tongue = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.065, 0.12, 10, 16),
      new THREE.MeshPhysicalMaterial({ color: '#fb7185', roughness: 0.3, clearcoat: 0.6 }),
    );
    tongue.position.set(0.08, -0.22, 0.04);
    tongue.rotation.z = -0.3;
    tongue.rotation.x = 0.45;
    tongue.visible = false;
    faceGroup.add(tongue);

    // 3D Particle Regeneration System (scatters when thrown, swirls in on respawn!)
    const particleMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
    });
    const particles = Array.from({ length: 28 }, (_, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06 + (i % 4) * 0.025, 10, 10), particleMat);
      m.userData = {
        angle: (i / 28) * Math.PI * 2,
        speed: 0.6 + (i % 5) * 0.25,
        radius: 0.8 + (i % 6) * 0.45,
        zOff: ((i % 7) - 3) * 0.35,
      };
      m.visible = false;
      scene.add(m);
      return m;
    });
    let particleLife = 0;

    // Sleek Orbiting Glass Rings
    const ringMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1,
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.035, 16, 72), ringMat);
    ring1.position.set(getHomeX(), 0, -0.4);
    ring1.rotation.set(1.15, 0.35, 0);
    scene.add(ring1);

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.022, 16, 72), ringMat);
    ring2.position.set(getHomeX(), 0, -0.5);
    ring2.rotation.set(-0.85, -0.45, 0.2);
    scene.add(ring2);

    // Floating Liquid Micro-Droplets
    const droplets = [
      { pos: [-3.4, 1.5, -0.6], r: 0.22 },
      { pos: [-2.4, -1.6, -0.3], r: 0.15 },
      { pos: [0.3, 1.85, -0.8], r: 0.18 },
      { pos: [3.6, -1.2, 0.4], r: 0.24 },
      { pos: [3.2, 1.6, -0.4], r: 0.14 },
      { pos: [0.4, -1.75, 0.2], r: 0.16 },
    ].map(({ pos, r }, idx) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 20), orbMat);
      m.position.set(...pos);
      m.userData = { base: pos, phase: idx * 1.2 };
      scene.add(m);
      return m;
    });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const spring = { sx: 1, sy: 1, sz: 1, vx: 0, vy: 0, vz: 0 };

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const { hidingEyes: hide, peeking: peek, hasError: err } = stateRef.current;
      const drag = dragRef.current;
      const thr = throwRef.current;
      let homeX = getHomeX();

      // Throw-out -> swap sides -> particle regeneration -> new rainbow orb!
      if (thr.flying) {
        orbGroup.position.x += thr.vx;
        orbGroup.position.y += thr.vy;
        orbGroup.rotation.z -= thr.vx * 0.16;

        if (Math.abs(orbGroup.position.x) > 5.8 || Math.abs(orbGroup.position.y) > 4.2) {
          thr.flying = false;
          thr.respawning = true;
          thr.respawnScale = 0.04;
          thr.rainbowIdx = (thr.rainbowIdx + 1) % RAINBOW_THEMES.length;
          thr.orbSide = thr.orbSide * -1; // Swap left <-> right!
          homeX = getHomeX();

          if (onSwapRef.current) {
            onSwapRef.current(thr.orbSide === 1 ? 'left' : 'right');
          }

          const nextTheme = RAINBOW_THEMES[thr.rainbowIdx];
          orbMat.color.set(nextTheme.orb);
          orbMat.sheenColor.set(nextTheme.core);
          drawBackdrop(bgCanvas, nextTheme);
          bgTex.needsUpdate = true;

          // Trigger particle regeneration swirl at the new homeX
          particleLife = 1.0;
          particleMat.color.set(nextTheme.light1);

          orbGroup.position.set(homeX, 0, 0);
          orbGroup.rotation.set(0, 0, 0);
        }
      } else if (thr.respawning) {
        thr.respawnScale += (1 - thr.respawnScale) * 0.14;
        orbGroup.position.x += (homeX - orbGroup.position.x) * 0.18;
        orbGroup.position.y += (0 - orbGroup.position.y) * 0.18;
        if (thr.respawnScale > 0.985) {
          thr.respawnScale = 1;
          thr.respawning = false;
        }
      }

      // Animate regenerating particles converging into the new orb
      if (particleLife > 0.02) {
        particleLife *= 0.93;
        particleMat.opacity = particleLife * 0.9;
        particles.forEach((p) => {
          p.visible = true;
          const r = p.userData.radius * particleLife * 1.8;
          const a = p.userData.angle + (1 - particleLife) * 4.5 * p.userData.speed;
          p.position.set(homeX + Math.cos(a) * r, Math.sin(a) * r, p.userData.zOff * particleLife);
          p.scale.setScalar(0.4 + particleLife * 0.9);
        });
      } else {
        particles.forEach((p) => {
          p.visible = false;
        });
      }

      const activeTheme = RAINBOW_THEMES[thr.rainbowIdx];

      const speed = drag.active || thr.flying ? 2.6 : err ? 2.8 : hide ? 0.65 : 1.35;
      const amp = drag.active || thr.flying ? 0.14 : err ? 0.16 : hide ? 0.05 : 0.095;
      const posAttr = orbGeo.attributes.position;
      const arr = posAttr.array;

      for (let i = 0; i < arr.length; i += 3) {
        const bx = basePositions[i];
        const by = basePositions[i + 1];
        const bz = basePositions[i + 2];
        const wave =
          Math.sin(bx * 2.1 + t * speed) *
          Math.cos(by * 2.1 + t * speed * 0.85) *
          Math.sin(bz * 2.1 + t * speed * 0.7);
        const scale = 1 + wave * amp;
        arr[i] = bx * scale;
        arr[i + 1] = by * scale;
        arr[i + 2] = bz * scale;
      }
      posAttr.needsUpdate = true;
      orbGeo.computeVertexNormals();

      const dragMag = Math.hypot(drag.dx, drag.dy);
      const targetSx = drag.active ? 1 + Math.abs(drag.dx) * 0.36 - Math.abs(drag.dy) * 0.16 : 1;
      const targetSy = drag.active ? 1 + Math.abs(drag.dy) * 0.36 - Math.abs(drag.dx) * 0.16 : 1;
      const targetSz = drag.active ? 1 - dragMag * 0.14 : 1;

      spring.vx = (spring.vx + (targetSx - spring.sx) * 0.18) * 0.76;
      spring.vy = (spring.vy + (targetSy - spring.sy) * 0.18) * 0.76;
      spring.vz = (spring.vz + (targetSz - spring.sz) * 0.18) * 0.76;
      spring.sx += spring.vx;
      spring.sy += spring.vy;
      spring.sz += spring.vz;

      const rs = thr.respawning ? thr.respawnScale : 1;
      orbGroup.scale.set(spring.sx * rs, spring.sy * rs, spring.sz * rs);

      const stretchMood = drag.mood % 5;
      const isStretching = (drag.active && dragMag > 0.06) || thr.flying;
      const blink = t % 3.7 > 3.55;

      let lScaleY = 1;
      let rScaleY = 1;
      let lScaleX = 1;
      let rScaleX = 1;
      let lOffX = 0;
      let rOffX = 0;
      let lOffY = 0;
      let rOffY = 0;
      let browLRot = Math.PI / 2;
      let browRRot = Math.PI / 2;
      let browLY = 0.4;
      let browRY = 0.4;

      if (hide) {
        lScaleY = 0.1;
        rScaleY = 0.1;
      } else if (peek) {
        rScaleY = 0.1;
      } else if (isStretching) {
        if (thr.flying || stretchMood === 0) {
          lScaleX = 1.38;
          lScaleY = 1.48;
          rScaleX = 1.38;
          rScaleY = 1.48;
          browLY = 0.54;
          browRY = 0.54;
          browLRot = Math.PI / 2 + 0.22;
          browRRot = Math.PI / 2 - 0.22;
        } else if (stretchMood === 1) {
          lOffX = 0.1;
          rOffX = -0.1;
          lScaleY = 1.15;
          rScaleY = 1.15;
          browLRot = Math.PI / 2 - 0.28;
          browRRot = Math.PI / 2 + 0.28;
        } else if (stretchMood === 2) {
          lScaleX = 1.45;
          lScaleY = 1.45;
          rScaleY = 0.16;
          browLY = 0.52;
          browRY = 0.32;
        } else if (stretchMood === 3) {
          lOffX = Math.cos(t * 14) * 0.08;
          lOffY = Math.sin(t * 14) * 0.08;
          rOffX = Math.cos(-t * 14) * 0.08;
          rOffY = Math.sin(-t * 14) * 0.08;
        } else {
          lScaleY = 0.14;
          rScaleY = 0.14;
          browLY = 0.46;
          browRY = 0.46;
        }
      } else if (blink) {
        lScaleY = 0.1;
        rScaleY = 0.1;
      }

      if (err && !isStretching) {
        browLRot = Math.PI / 2 - 0.25;
        browRRot = Math.PI / 2 + 0.25;
      }

      leftEye.scale.x += (lScaleX - leftEye.scale.x) * 0.26;
      leftEye.scale.y += (lScaleY - leftEye.scale.y) * 0.28;
      rightEye.scale.x += (rScaleX - rightEye.scale.x) * 0.26;
      rightEye.scale.y += (rScaleY - rightEye.scale.y) * 0.28;
      leftEye.position.x += (-0.36 + lOffX - leftEye.position.x) * 0.28;
      leftEye.position.y += (0.14 + lOffY - leftEye.position.y) * 0.28;
      rightEye.position.x += (0.36 + rOffX - rightEye.position.x) * 0.28;
      rightEye.position.y += (0.14 + rOffY - rightEye.position.y) * 0.28;

      leftBrow.rotation.z += (browLRot - leftBrow.rotation.z) * 0.22;
      rightBrow.rotation.z += (browRRot - rightBrow.rotation.z) * 0.22;
      leftBrow.position.y += (browLY - leftBrow.position.y) * 0.22;
      rightBrow.position.y += (browRY - rightBrow.position.y) * 0.22;

      if (isStretching && (thr.flying || stretchMood === 0 || stretchMood === 3)) {
        mouthCurve.visible = false;
        mouthO.visible = true;
        tongue.visible = false;
      } else {
        mouthCurve.visible = true;
        mouthO.visible = false;
        mouthCurve.rotation.z = err ? 0 : isStretching && stretchMood === 2 ? Math.PI + 0.25 : Math.PI;
        mouthCurve.position.y = err ? -0.16 : -0.1;
        mouthCurve.scale.setScalar(isStretching && stretchMood === 4 ? 1.45 : 1);
        tongue.visible = isStretching && (stretchMood === 1 || stretchMood === 2);
      }

      light1.color.set(err ? '#fb7185' : activeTheme.light1);
      light2.color.set(err ? '#f43f5e' : activeTheme.light2);
      orbMat.roughness += ((hide ? 0.28 : 0.08) - orbMat.roughness) * 0.08;

      let shakeX = 0;
      if (pulseRef.current > 0.01) {
        shakeX = Math.sin(t * 38) * 0.12 * pulseRef.current;
        pulseRef.current *= 0.92;
      } else {
        pulseRef.current = 0;
      }

      if (!thr.flying && !thr.respawning) {
        const targetX = homeX + shakeX + (drag.active ? drag.dx * 0.65 : 0);
        const targetY = Math.sin(t * 1.8) * 0.08 + (drag.active ? drag.dy * 0.65 : 0);
        orbGroup.position.x += (targetX - orbGroup.position.x) * 0.22;
        orbGroup.position.y += (targetY - orbGroup.position.y) * 0.22;
        orbGroup.rotation.y += ((hide ? 0 : pointerRef.current.x * 0.38) - orbGroup.rotation.y) * 0.08;
        orbGroup.rotation.x += ((hide ? 0.1 : -pointerRef.current.y * 0.28) - orbGroup.rotation.x) * 0.08;
      }

      ring1.position.x += (homeX - ring1.position.x) * 0.08;
      ring2.position.x += (homeX - ring2.position.x) * 0.08;
      ring1.rotation.z = t * 0.22;
      ring1.rotation.y = 0.35 + pointerRef.current.x * 0.25;
      ring2.rotation.z = -t * 0.18;
      ring2.rotation.x = -0.85 - pointerRef.current.y * 0.25;

      droplets.forEach((d) => {
        const [bx, by] = d.userData.base;
        d.position.y = by + Math.sin(t * 1.4 + d.userData.phase) * 0.18;
        d.position.x = bx + Math.cos(t * 1.1 + d.userData.phase) * 0.1;
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handlePointerDown = (e) => {
    if (throwRef.current.flying) return;
    dragRef.current = {
      active: true,
      sx: e.clientX,
      sy: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      mood: dragRef.current.mood + 1,
    };
  };

  return (
    <div
      ref={mountRef}
      onPointerDown={handlePointerDown}
      title="Drag to stretch or fling out of window to swap sides & spawn next rainbow color!"
      className="w-full h-full cursor-grab active:cursor-grabbing"
    />
  );
};

export default SkyYeti3DScene;

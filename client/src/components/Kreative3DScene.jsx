import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const createStripeTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const stripes = 12;
  const stripeH = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f6c338' : '#f8fafc';
    ctx.fillRect(0, i * stripeH, canvas.width, stripeH);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

const Kreative3DScene = ({
  bothClosed = false,
  oneEyeOpen = false,
  hasError = false,
  errorTrigger = 0,
}) => {
  const mountRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const stateRef = useRef({ bothClosed, oneEyeOpen, hasError });
  const shakeRef = useRef(0);

  useEffect(() => {
    stateRef.current = { bothClosed, oneEyeOpen, hasError };
  }, [bothClosed, oneEyeOpen, hasError]);

  useEffect(() => {
    if (errorTrigger) shakeRef.current = 1;
  }, [errorTrigger]);

  useEffect(() => {
    const onMove = (e) => {
      pointerRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 450;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eceef2');

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
    camera.position.set(0, 0, 8.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    // Bright soft studio lighting
    scene.add(new THREE.HemisphereLight('#ffffff', '#cbd5e1', 1.5));
    const keyLight = new THREE.DirectionalLight('#ffffff', 1.85);
    keyLight.position.set(3.5, 6, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#ddd6fe', 0.9);
    rimLight.position.set(-5, -2, 4);
    scene.add(rimLight);

    // Central Cute 3D Lavender Flower-Puff Character (centered with breathing space)
    const flowerGroup = new THREE.Group();
    scene.add(flowerGroup);

    const petalMat = new THREE.MeshPhysicalMaterial({
      color: '#9f87ff',
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.78,
      clearcoatRoughness: 0.15,
    });

    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.86, 36, 36), petalMat);
    coreMesh.scale.set(1, 1, 0.72);
    flowerGroup.add(coreMesh);

    const lobeGeo = new THREE.CapsuleGeometry(0.27, 0.52, 16, 28);
    const lobeCount = 14;
    for (let i = 0; i < lobeCount; i++) {
      const angle = (i / lobeCount) * Math.PI * 2;
      const lobe = new THREE.Mesh(lobeGeo, petalMat);
      lobe.position.set(Math.cos(angle) * 0.66, Math.sin(angle) * 0.66, 0);
      lobe.rotation.z = angle - Math.PI / 2;
      lobe.scale.set(1.06, 1, 0.88);
      flowerGroup.add(lobe);
    }

    // Cute Face (big glossy eyes, rosy cheeks, happy smile)
    const faceGroup = new THREE.Group();
    faceGroup.position.set(0, -0.02, 0.64);
    flowerGroup.add(faceGroup);

    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: '#0b0e17',
      roughness: 0.06,
      clearcoat: 1,
    });
    const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    const makeEye = (x) => {
      const g = new THREE.Group();
      g.position.set(x, 0.07, 0);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 24), eyeMat);
      ball.scale.set(0.85, 1.15, 0.72);
      const shineBig = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), shineMat);
      shineBig.position.set(-0.038, 0.06, 0.095);
      const shineSmall = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), shineMat);
      shineSmall.position.set(0.035, -0.04, 0.092);
      g.add(ball, shineBig, shineSmall);
      return g;
    };

    const leftEye = makeEye(-0.31);
    const rightEye = makeEye(0.31);
    faceGroup.add(leftEye, rightEye);

    // Rosy Pink Cheeks
    const cheekMat = new THREE.MeshStandardMaterial({
      color: '#f9a8d4',
      roughness: 0.5,
      transparent: true,
      opacity: 0.65,
    });
    [-0.48, 0.48].forEach((cx) => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), cheekMat);
      cheek.scale.set(1.25, 0.75, 0.4);
      cheek.position.set(cx, -0.09, -0.01);
      faceGroup.add(cheek);
    });

    // Happy Little Curved Smile
    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.028, 12, 24, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#1e1b2e', roughness: 0.3 }),
    );
    mouth.position.set(0, -0.1, 0.03);
    mouth.rotation.z = Math.PI;
    faceGroup.add(mouth);

    // Fewer, smaller floating accents with generous breathing space
    const stripedSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.02, 40, 40),
      new THREE.MeshStandardMaterial({ map: createStripeTexture(), roughness: 0.32 }),
    );
    stripedSphere.position.set(-1.75, 1.65, -1.4);
    stripedSphere.rotation.set(0.2, 0.35, -0.4);
    scene.add(stripedSphere);

    const blueSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 36, 36),
      new THREE.MeshStandardMaterial({ color: '#7ca2fb', roughness: 0.34 }),
    );
    blueSphere.position.set(1.75, 1.45, -1.4);
    scene.add(blueSphere);

    const blueTorus = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.18, 24, 44),
      new THREE.MeshStandardMaterial({ color: '#6b78f8', roughness: 0.28 }),
    );
    blueTorus.position.set(-1.68, -1.45, -0.35);
    blueTorus.rotation.set(0.35, 0.85, 0.15);
    scene.add(blueTorus);

    // 2 small translucent glass bubbles
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.04,
      metalness: 0.04,
      transparent: true,
      opacity: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    });
    const bubbles = [
      { pos: [1.45, -1.15, 0.7], r: 0.42 },
      { pos: [1.85, -0.55, 0.9], r: 0.2 },
    ].map(({ pos, r }) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 24), bubbleMat);
      m.position.set(...pos);
      m.userData.baseY = pos[1];
      scene.add(m);
      return m;
    });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 450;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const { bothClosed: closed, oneEyeOpen: wink, hasError: err } = stateRef.current;

      const blink = t % 3.6 > 3.45;
      const leftClosed = closed || blink;
      const rightClosed = closed || wink || blink;
      leftEye.scale.y += ((leftClosed ? 0.1 : 1) - leftEye.scale.y) * 0.28;
      rightEye.scale.y += ((rightClosed ? 0.1 : 1) - rightEye.scale.y) * 0.28;

      let shakeX = 0;
      if (shakeRef.current > 0.01) {
        shakeX = Math.sin(t * 42) * 0.14 * shakeRef.current;
        shakeRef.current *= 0.91;
      } else {
        shakeRef.current = 0;
      }

      // Playful squash-and-stretch bounce!
      const bounceWave = Math.abs(Math.sin(t * 2.2));
      const squash = Math.sin(t * 4.4) * 0.045;
      flowerGroup.position.y = -0.08 + bounceWave * 0.26;
      flowerGroup.scale.set(1 - squash * 0.6, 1 + squash, 1);

      const targetRotY = closed ? 0 : pointerRef.current.x * 0.36;
      const targetRotX = closed ? 0.12 : -pointerRef.current.y * 0.24;
      flowerGroup.rotation.y += (targetRotY - flowerGroup.rotation.y) * 0.09;
      flowerGroup.rotation.x += (targetRotX - flowerGroup.rotation.x) * 0.09;
      flowerGroup.position.x = shakeX;
      flowerGroup.rotation.z = Math.sin(t * 2.2) * 0.06 + (err ? 0.04 : 0);

      mouth.rotation.z = err ? 0 : Math.PI;
      mouth.position.y = err ? -0.15 : -0.1;

      stripedSphere.position.y = 1.65 + Math.sin(t * 1.1) * 0.1;
      stripedSphere.rotation.y = 0.35 + t * 0.15;
      blueSphere.position.y = 1.45 + Math.cos(t * 1.2) * 0.1;
      blueTorus.position.y = -1.45 + Math.sin(t * 1.35) * 0.12;
      blueTorus.rotation.x = 0.35 + Math.sin(t * 0.8) * 0.2;

      bubbles.forEach((b, idx) => {
        b.position.y = b.userData.baseY + Math.sin(t * 1.5 + idx * 1.4) * 0.12;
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
  }, [hasError]);

  return <div ref={mountRef} className="w-full h-full" />;
};

export default Kreative3DScene;

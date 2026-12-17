import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const addCapsuleStroke = (group, x1, y1, x2, y2, radius, mat) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, len, 12, 20), mat);
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
  mesh.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
  group.add(mesh);
};

const buildLetterGeometry = (char, mat) => {
  const g = new THREE.Group();
  const r = 0.14;
  switch (char) {
    case 'V':
      addCapsuleStroke(g, -0.34, 0.45, 0, -0.45, r, mat);
      addCapsuleStroke(g, 0.34, 0.45, 0, -0.45, r, mat);
      break;
    case 'A':
      addCapsuleStroke(g, -0.34, -0.45, 0, 0.45, r, mat);
      addCapsuleStroke(g, 0.34, -0.45, 0, 0.45, r, mat);
      addCapsuleStroke(g, -0.2, -0.08, 0.2, -0.08, r * 0.85, mat);
      break;
    case 'H':
      addCapsuleStroke(g, -0.3, -0.45, -0.3, 0.45, r, mat);
      addCapsuleStroke(g, 0.3, -0.45, 0.3, 0.45, r, mat);
      addCapsuleStroke(g, -0.3, 0, 0.3, 0, r * 0.85, mat);
      break;
    case 'L':
      addCapsuleStroke(g, -0.24, 0.45, -0.24, -0.45, r, mat);
      addCapsuleStroke(g, -0.24, -0.45, 0.28, -0.45, r, mat);
      break;
    case 'Y':
      addCapsuleStroke(g, -0.32, 0.45, 0, 0.02, r, mat);
      addCapsuleStroke(g, 0.32, 0.45, 0, 0.02, r, mat);
      addCapsuleStroke(g, 0, 0.02, 0, -0.45, r, mat);
      break;
    default:
      break;
  }
  return g;
};

const VahlayLetters3DScene = ({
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

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 220;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.05, 8.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.appendChild(renderer.domElement);

    // Rich Studio Lighting (warm crimson fill)
    scene.add(new THREE.HemisphereLight('#ffffff', '#7f1d1d', 1.45));
    const key = new THREE.DirectionalLight('#ffffff', 2.0);
    key.position.set(3, 6, 7);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#fca5a5', 1.15);
    rim.position.set(-5, -2, 4);
    scene.add(rim);

    // Subtle floating 3D background orbs for depth
    const orbConfigs = [
      { pos: [-3.4, 0.9, -2.5], r: 0.55, color: '#ef4444' },
      { pos: [3.2, -0.7, -2.2], r: 0.65, color: '#f43f5e' },
      { pos: [0.4, 1.2, -3.0], r: 0.45, color: '#fb923c' },
    ];
    const orbs = orbConfigs.map((cfg) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.r, 24, 24),
        new THREE.MeshPhysicalMaterial({ color: cfg.color, roughness: 0.25, clearcoat: 0.7, transparent: true, opacity: 0.45 }),
      );
      m.position.set(...cfg.pos);
      m.userData.baseY = cfg.pos[1];
      scene.add(m);
      return m;
    });

    const redVinylMat = new THREE.MeshPhysicalMaterial({
      color: '#ef4444',
      emissive: '#450a0a',
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.06,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    const scleraMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const pupilMat = new THREE.MeshPhysicalMaterial({ color: '#090d16', roughness: 0.06, clearcoat: 1 });
    const mouthMat = new THREE.MeshStandardMaterial({ color: '#2b0404', roughness: 0.3 });

    const letters = ['V', 'A', 'H', 'L', 'A', 'Y'];
    const spacing = 1.22;
    const startX = -((letters.length - 1) * spacing) / 2;

    const letterObjs = letters.map((char, i) => {
      const root = new THREE.Group();
      root.position.set(startX + i * spacing, 0.05, 0);

      const body = buildLetterGeometry(char, redVinylMat);
      root.add(body);

      // Face mounted directly on the 3D letter
      const face = new THREE.Group();
      const faceY = char === 'V' ? 0.08 : char === 'L' ? -0.08 : 0.02;
      face.position.set(0, faceY, 0.18);
      root.add(face);

      const makeEye = (ex) => {
        const eg = new THREE.Group();
        eg.position.set(ex, 0.05, 0);
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 20), scleraMat);
        sclera.scale.set(1, 1.05, 0.55);
        const pupilGroup = new THREE.Group();
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.064, 18, 18), pupilMat);
        pupil.position.z = 0.048;
        const shine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), scleraMat);
        shine.position.set(-0.02, 0.024, 0.098);
        pupilGroup.add(pupil, shine);
        eg.add(sclera, pupilGroup);
        eg.userData.pupilGroup = pupilGroup;
        return eg;
      };

      const leftEye = makeEye(-0.15);
      const rightEye = makeEye(0.15);
      face.add(leftEye, rightEye);

      const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 10, 20, Math.PI), mouthMat);
      mouth.position.set(0, -0.1, 0.03);
      mouth.rotation.z = Math.PI;
      face.add(mouth);

      scene.add(root);
      return { root, leftEye, rightEye, mouth, idx: i };
    });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 560;
      const h = container.clientHeight || 220;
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

      let shakeX = 0;
      if (shakeRef.current > 0.01) {
        shakeX = Math.sin(t * 42) * 0.14 * shakeRef.current;
        shakeRef.current *= 0.9;
      } else {
        shakeRef.current = 0;
      }

      const blink = t % 4.0 > 3.85;
      const px = closed ? 0 : pointerRef.current.x * 0.032;
      const py = closed ? 0 : pointerRef.current.y * 0.026;

      letterObjs.forEach(({ root, leftEye, rightEye, mouth, idx }) => {
        root.position.y = 0.05 + Math.sin(t * 2.0 + idx * 0.65) * 0.08;
        root.position.x = startX + idx * spacing + shakeX;
        root.rotation.y += (pointerRef.current.x * 0.25 - root.rotation.y) * 0.08;
        root.rotation.x += (-pointerRef.current.y * 0.18 - root.rotation.x) * 0.08;

        const leftClosed = closed || blink;
        const rightClosed = closed || wink || blink;

        leftEye.scale.y += ((leftClosed ? 0.1 : 1) - leftEye.scale.y) * 0.28;
        rightEye.scale.y += ((rightClosed ? 0.1 : 1) - rightEye.scale.y) * 0.28;

        [leftEye, rightEye].forEach((eye) => {
          eye.userData.pupilGroup.position.x += (px - eye.userData.pupilGroup.position.x) * 0.22;
          eye.userData.pupilGroup.position.y += (py - eye.userData.pupilGroup.position.y) * 0.22;
        });

        mouth.rotation.z = err ? 0 : Math.PI;
        mouth.position.y = err ? -0.14 : -0.1;
      });

      orbs.forEach((o, i) => {
        o.position.y = o.userData.baseY + Math.sin(t * 1.1 + i * 1.8) * 0.15;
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

  return <div ref={mountRef} className="w-full h-full" />;
};

export default VahlayLetters3DScene;

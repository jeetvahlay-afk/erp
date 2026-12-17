import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const SkyYeti3DScene = ({
  hidingEyes = false,
  peeking = false,
  helloActive = true,
  hasError = false,
  errorTrigger = 0,
}) => {
  const mountRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const stateRef = useRef({ hidingEyes, peeking, helloActive, hasError });
  const shakeRef = useRef(0);

  useEffect(() => {
    stateRef.current = { hidingEyes, peeking, helloActive, hasError };
  }, [hidingEyes, peeking, helloActive, hasError]);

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
    scene.background = new THREE.Color('#8ac9f4');

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.45, 7.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    // Bright outdoor daylight lighting
    scene.add(new THREE.HemisphereLight('#ffffff', '#6ea848', 1.3));
    const sun = new THREE.DirectionalLight('#fffbeb', 1.85);
    sun.position.set(4, 7, 6);
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#bae6fd', 0.65);
    fill.position.set(-5, 2, 4);
    scene.add(fill);

    // 3D Grassy Hill
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 48, 32),
      new THREE.MeshStandardMaterial({ color: '#4d8832', roughness: 0.92 }),
    );
    hill.position.set(0, -6.55, -0.5);
    hill.scale.set(1.3, 1, 1);
    scene.add(hill);

    // 3D Puffy Clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
    const makeCloud = (x, y, z, s = 1) => {
      const g = new THREE.Group();
      const puffs = [
        [0, 0, 0, 0.65],
        [-0.55, -0.1, 0.05, 0.48],
        [0.55, -0.08, 0.05, 0.52],
        [0.2, 0.25, -0.05, 0.42],
      ];
      puffs.forEach(([px, py, pz, r]) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 20), cloudMat);
        m.position.set(px, py, pz);
        g.add(m);
      });
      g.position.set(x, y, z);
      g.scale.setScalar(s);
      g.userData.baseX = x;
      scene.add(g);
      return g;
    };
    const clouds = [
      makeCloud(-2.0, 2.0, -3.5, 1.1),
      makeCloud(2.2, 1.7, -4.0, 1.25),
      makeCloud(0.2, 2.5, -4.8, 0.95),
    ];

    // 3D Yeti Character
    const yeti = new THREE.Group();
    yeti.position.set(0, -0.25, 0);
    scene.add(yeti);

    const furMat = new THREE.MeshStandardMaterial({ color: '#f3f7fc', roughness: 0.82 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#78bdf0', roughness: 0.45 });
    const darkEyeMat = new THREE.MeshPhysicalMaterial({ color: '#0b1320', roughness: 0.08, clearcoat: 1 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    // Torso
    const torso = new THREE.Mesh(new THREE.SphereGeometry(1.05, 36, 36), furMat);
    torso.scale.set(1.04, 1.12, 0.92);
    torso.position.set(0, -0.22, 0);
    yeti.add(torso);

    // Legs & Blue Feet
    [-0.44, 0.44].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.35, 12, 20), furMat);
      leg.position.set(lx, -1.25, 0.05);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 20), skinMat);
      foot.scale.set(1.05, 0.55, 1.3);
      foot.position.set(lx, -1.55, 0.18);
      yeti.add(leg, foot);
    });

    // Head Group (follows cursor)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.98, 0.08);
    yeti.add(headGroup);

    const headFur = new THREE.Mesh(new THREE.SphereGeometry(0.84, 36, 36), furMat);
    headFur.scale.set(1.04, 0.98, 0.95);
    headGroup.add(headFur);

    // Spiky 3D Hair Tufts on top
    const tufts = [
      [0, 0.92, 0, 0.28, 0.65, 0],
      [-0.25, 0.85, 0.08, 0.22, 0.5, 0.35],
      [0.25, 0.85, 0.08, 0.22, 0.5, -0.35],
      [0.05, 0.88, -0.18, 0.24, 0.52, -0.15],
    ];
    tufts.forEach(([tx, ty, tz, r, h, rz]) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), furMat);
      cone.position.set(tx, ty, tz);
      cone.rotation.z = rz;
      headGroup.add(cone);
    });

    // Sky-Blue Face
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 32), skinMat);
    face.scale.set(1.08, 0.9, 0.55);
    face.position.set(0, -0.02, 0.52);
    headGroup.add(face);

    // Cute Ears
    [-0.82, 0.82].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 20), skinMat);
      ear.scale.set(0.75, 1, 0.6);
      ear.position.set(ex, 0.05, 0.15);
      headGroup.add(ear);
    });

    // 3D Eyes (follow cursor + blink)
    const makeEye = (ex) => {
      const g = new THREE.Group();
      g.position.set(ex, 0.08, 0.82);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), whiteMat);
      sclera.scale.set(1, 1.05, 0.6);
      const pupilGroup = new THREE.Group();
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 24), darkEyeMat);
      pupil.position.z = 0.075;
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), whiteMat);
      shine.position.set(-0.035, 0.04, 0.165);
      pupilGroup.add(pupil, shine);
      g.add(sclera, pupilGroup);
      g.userData.pupilGroup = pupilGroup;
      return g;
    };
    const leftEye = makeEye(-0.24);
    const rightEye = makeEye(0.24);
    headGroup.add(leftEye, rightEye);

    // Nose & Smile
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#4c94cf', roughness: 0.4 }),
    );
    nose.scale.set(1.3, 0.8, 0.8);
    nose.position.set(0, -0.08, 0.86);
    headGroup.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.03, 12, 24, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#1d466b', roughness: 0.4 }),
    );
    smile.position.set(0, -0.2, 0.82);
    smile.rotation.z = Math.PI;
    headGroup.add(smile);

    // Articulated 3D Arms (Left = Yeti's right waving arm; Right = Yeti's left arm)
    const makeArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.96, 0.34, 0.12);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.56, 14, 24), furMat);
      sleeve.position.set(side * 0.14, -0.34, 0.06);
      sleeve.rotation.z = side * 0.25;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 20), skinMat);
      hand.position.set(side * 0.24, -0.68, 0.12);
      pivot.add(sleeve, hand);
      yeti.add(pivot);
      return pivot;
    };

    const leftArm = makeArm(-1); // viewer-left arm (waves hello!)
    const rightArm = makeArm(1); // viewer-right arm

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
      const { hidingEyes: hide, peeking: peek, helloActive: hello, hasError: err } = stateRef.current;

      // Error shake
      let shakeX = 0;
      if (shakeRef.current > 0.01) {
        shakeX = Math.sin(t * 40) * 0.16 * shakeRef.current;
        shakeRef.current *= 0.9;
      } else {
        shakeRef.current = 0;
      }

      // Yeti idle breathing
      yeti.position.y = -0.25 + Math.sin(t * 2.1) * 0.05;
      yeti.position.x = shakeX;
      yeti.rotation.y += (pointerRef.current.x * 0.22 - yeti.rotation.y) * 0.07;

      // Head & Eye cursor tracking
      const targetHeadY = hide ? 0 : pointerRef.current.x * 0.34;
      const targetHeadX = hide ? 0.12 : -pointerRef.current.y * 0.24;
      headGroup.rotation.y += (targetHeadY - headGroup.rotation.y) * 0.1;
      headGroup.rotation.x += (targetHeadX - headGroup.rotation.x) * 0.1;

      const blink = t % 4.1 > 3.95;
      const leftClosed = hide || blink;
      const rightClosed = hide || peek || blink;
      leftEye.scale.y += ((leftClosed ? 0.1 : 1) - leftEye.scale.y) * 0.28;
      rightEye.scale.y += ((rightClosed ? 0.1 : 1) - rightEye.scale.y) * 0.28;

      smile.rotation.z = err ? 0 : Math.PI;
      smile.position.y = err ? -0.24 : -0.2;

      const px = hide ? 0 : pointerRef.current.x * 0.055;
      const py = hide ? 0 : pointerRef.current.y * 0.045;
      [leftEye, rightEye].forEach((eye) => {
        eye.userData.pupilGroup.position.x += (px - eye.userData.pupilGroup.position.x) * 0.2;
        eye.userData.pupilGroup.position.y += (py - eye.userData.pupilGroup.position.y) * 0.2;
      });

      // Arm animations: Hello wave -> Hide eyes -> Peek
      let lRotZ = 0;
      let lRotX = 0;
      let rRotZ = 0;
      let rRotX = 0;

      if (hide) {
        lRotZ = -2.25;
        lRotX = -1.15;
        rRotZ = 2.25;
        rRotX = -1.15;
      } else if (peek) {
        lRotZ = -1.75;
        lRotX = -0.95;
        rRotZ = 0.5;
        rRotX = -0.25;
      } else if (hello) {
        lRotZ = -2.35 + Math.sin(t * 7.5) * 0.32;
        lRotX = -0.25;
        rRotZ = 0.08 + Math.sin(t * 2.1) * 0.04;
      } else {
        lRotZ = -0.08 + Math.sin(t * 2.1) * 0.04;
        rRotZ = 0.08 - Math.sin(t * 2.1) * 0.04;
      }

      leftArm.rotation.z += (lRotZ - leftArm.rotation.z) * 0.12;
      leftArm.rotation.x += (lRotX - leftArm.rotation.x) * 0.12;
      rightArm.rotation.z += (rRotZ - rightArm.rotation.z) * 0.12;
      rightArm.rotation.x += (rRotX - rightArm.rotation.x) * 0.12;

      // Drift clouds slowly
      clouds.forEach((c, i) => {
        c.position.x = c.userData.baseX + Math.sin(t * 0.25 + i * 2) * 0.35;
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

export default SkyYeti3DScene;

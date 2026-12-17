import { useEffect, useRef } from 'react';

const PALETTES = [
  {
    bellInner: 'rgba(255, 232, 246, 0.96)',
    bellMid: 'rgba(235, 130, 205, 0.82)',
    bellOuter: 'rgba(131, 24, 98, 0.68)',
    stripe: 'rgba(219, 24, 102, 0.92)',
    rim: 'rgba(249, 168, 212, 0.92)',
    tentacle: 'rgba(225, 29, 116, 0.56)',
    oralArm: 'rgba(245, 194, 236, 0.45)',
    frill: 'rgba(232, 160, 224, 0.34)',
    glow: 'rgba(236, 72, 153, 0.38)',
  },
  {
    bellInner: 'rgba(238, 228, 255, 0.92)',
    bellMid: 'rgba(167, 139, 250, 0.72)',
    bellOuter: 'rgba(91, 33, 182, 0.58)',
    stripe: 'rgba(139, 92, 246, 0.86)',
    rim: 'rgba(216, 180, 254, 0.88)',
    tentacle: 'rgba(167, 139, 250, 0.48)',
    oralArm: 'rgba(221, 214, 254, 0.4)',
    frill: 'rgba(196, 181, 253, 0.28)',
    glow: 'rgba(139, 92, 246, 0.32)',
  },
  {
    bellInner: 'rgba(255, 234, 244, 0.9)',
    bellMid: 'rgba(244, 114, 182, 0.7)',
    bellOuter: 'rgba(157, 23, 77, 0.58)',
    stripe: 'rgba(225, 29, 72, 0.85)',
    rim: 'rgba(251, 182, 206, 0.85)',
    tentacle: 'rgba(244, 114, 182, 0.44)',
    oralArm: 'rgba(253, 210, 230, 0.38)',
    frill: 'rgba(249, 168, 212, 0.26)',
    glow: 'rgba(219, 39, 119, 0.3)',
  },
];

const createJellyfish = (width, height, index, total, variant) => {
  if (variant === 'hero') {
    const isMain = index === 0;
    const baseScale = Math.min(width, height) * (isMain ? 0.0033 : 0.0022);
    return {
      x: isMain ? width * 0.52 : width * 0.82,
      y: isMain ? height * 0.52 : height * 0.28,
      baseX: isMain ? width * 0.52 : width * 0.82,
      baseY: isMain ? height * 0.52 : height * 0.28,
      vx: 0,
      vy: 0,
      angle: isMain ? -Math.PI * 0.46 : -Math.PI * 0.34,
      targetAngle: isMain ? -Math.PI * 0.46 : -Math.PI * 0.34,
      scale: baseScale,
      bellRadius: 58 * baseScale,
      phase: isMain ? 0.4 : 2.1,
      pulseSpeed: isMain ? 0.02 : 0.025,
      palette: PALETTES[index % PALETTES.length],
      tentacleCount: isMain ? 16 : 10,
      oralArmCount: isMain ? 6 : 4,
      isHero: true,
    };
  }

  const isFeatured = index < 2;
  const scale = isFeatured
    ? 1.55 + index * 0.35
    : 0.55 + (index / Math.max(total - 1, 1)) * 0.75;

  return {
    x: isFeatured ? (index === 0 ? width * 0.22 : width * 0.78) : width * ((index * 0.31 + 0.12) % 1),
    y: isFeatured ? (index === 0 ? height * 0.55 : height * 0.38) : height * ((index * 0.43 + 0.15) % 1),
    vx: (Math.random() - 0.5) * 0.28,
    vy: -(0.16 + Math.random() * 0.26),
    angle: isFeatured ? (index === 0 ? 0.35 : -0.5) : (Math.random() - 0.5) * 0.9,
    targetAngle: isFeatured ? (index === 0 ? 0.35 : -0.5) : (Math.random() - 0.5) * 0.9,
    scale,
    bellRadius: 58 * scale,
    phase: Math.random() * Math.PI * 2,
    pulseSpeed: 0.022 + Math.random() * 0.01,
    palette: PALETTES[index % PALETTES.length],
    tentacleCount: isFeatured ? 14 : 8,
    oralArmCount: isFeatured ? 5 : 3,
    isHero: isFeatured,
  };
};

const drawJellyfish = (ctx, jelly, time) => {
  const {
    x,
    y,
    angle,
    bellRadius,
    phase,
    palette,
    tentacleCount,
    oralArmCount,
  } = jelly;

  const pulse = Math.sin(time * jelly.pulseSpeed * 60 + phase);
  const squeezeX = 1 + pulse * 0.085;
  const squeezeY = 1 - pulse * 0.075;
  const rx = bellRadius * squeezeX;
  const ry = bellRadius * 0.76 * squeezeY;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Ambient bioluminescent glow
  const glowGrad = ctx.createRadialGradient(0, -ry * 0.1, rx * 0.1, 0, 0, rx * 2.4);
  glowGrad.addColorStop(0, palette.glow);
  glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Lacy ruffled oral arms
  for (let i = 0; i < oralArmCount; i += 1) {
    const spread = oralArmCount === 1 ? 0 : (i / (oralArmCount - 1) - 0.5) * rx * 0.78;
    const armLen = bellRadius * (2.6 + (i % 2) * 0.55);

    ctx.beginPath();
    ctx.moveTo(spread, ry * 0.1);
    const segments = 22;
    for (let s = 1; s <= segments; s += 1) {
      const t = s / segments;
      const sway = Math.sin(t * 7.5 - time * 2.2 + phase + i * 1.1) * (10 + t * 20) * jelly.scale;
      const ripple = Math.cos(t * 15 - time * 3.1 + i) * 5 * jelly.scale;
      ctx.lineTo(spread + sway + ripple, ry * 0.1 + t * armLen);
    }
    ctx.strokeStyle = palette.frill;
    ctx.lineWidth = (12 - (i % 2) * 3) * jelly.scale;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = palette.oralArm;
    ctx.lineWidth = (4.5 - (i % 2) * 1.2) * jelly.scale;
    ctx.stroke();
  }

  // Long crimson/magenta marginal tentacles
  for (let i = 0; i < tentacleCount; i += 1) {
    const frac = tentacleCount === 1 ? 0.5 : i / (tentacleCount - 1);
    const startX = (frac - 0.5) * rx * 1.76;
    const tentacleLen = bellRadius * (3.3 + ((i * 7) % 3) * 0.7);

    ctx.beginPath();
    ctx.moveTo(startX, ry * 0.22);
    const segments = 24;
    for (let s = 1; s <= segments; s += 1) {
      const t = s / segments;
      const wave =
        Math.sin(t * 6.5 - time * 2.0 + phase + i * 0.65) * (8 + t * 24) * jelly.scale;
      ctx.lineTo(startX + wave + (frac - 0.5) * t * 14 * jelly.scale, ry * 0.22 + t * tentacleLen);
    }
    ctx.strokeStyle = palette.tentacle;
    ctx.lineWidth = Math.max(0.9, 1.45 * jelly.scale);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Bell dome
  ctx.beginPath();
  ctx.moveTo(-rx, ry * 0.25);
  ctx.bezierCurveTo(-rx * 1.04, -ry * 1.12, rx * 1.04, -ry * 1.12, rx, ry * 0.25);

  // Scalloped bottom rim
  const scallops = 8;
  for (let s = scallops; s >= 1; s -= 1) {
    const x1 = -rx + ((2 * rx) / scallops) * s;
    const x2 = -rx + ((2 * rx) / scallops) * (s - 1);
    const midX = (x1 + x2) / 2;
    const dip = ry * (0.35 + (s % 2) * 0.07);
    ctx.quadraticCurveTo(midX, dip, x2, ry * 0.22);
  }
  ctx.closePath();

  const bellGrad = ctx.createRadialGradient(0, -ry * 0.35, rx * 0.1, 0, -ry * 0.1, rx * 1.15);
  bellGrad.addColorStop(0, palette.bellInner);
  bellGrad.addColorStop(0.52, palette.bellMid);
  bellGrad.addColorStop(1, palette.bellOuter);
  ctx.fillStyle = bellGrad;
  ctx.fill();

  // Chrysaora radial stripes along the bell
  ctx.save();
  ctx.clip();
  const stripeCount = 11;
  for (let i = 0; i < stripeCount; i += 1) {
    const t = (i / (stripeCount - 1)) * 2 - 1;
    ctx.beginPath();
    ctx.moveTo(t * rx * 0.16, -ry * 0.96);
    ctx.quadraticCurveTo(t * rx * 0.72, -ry * 0.45, t * rx * 0.98, ry * 0.34);
    ctx.strokeStyle = palette.stripe;
    ctx.lineWidth = Math.max(1.3, (4.0 - Math.abs(t) * 1.5) * jelly.scale);
    ctx.stroke();
  }
  ctx.restore();

  // Luminous bell rim highlight
  ctx.beginPath();
  ctx.moveTo(-rx * 0.96, ry * 0.16);
  ctx.bezierCurveTo(-rx * 0.98, -ry * 1.06, rx * 0.98, -ry * 1.06, rx * 0.96, ry * 0.16);
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = Math.max(1.2, 2.0 * jelly.scale);
  ctx.stroke();

  ctx.restore();
};

const JellyfishCanvas = ({ variant = 'ambient', className = '' }) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    let width = canvas.clientWidth || window.innerWidth;
    let height = canvas.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const jellyCount = variant === 'hero' ? 2 : 8;
    const jellies = Array.from({ length: jellyCount }, (_, i) =>
      createJellyfish(width, height, i, jellyCount, variant)
    );

    const particleCount = variant === 'hero' ? 40 : 80;
    const particles = Array.from({ length: particleCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.8,
      vy: -(0.08 + Math.random() * 0.24),
      vx: (Math.random() - 0.5) * 0.14,
      alpha: 0.16 + Math.random() * 0.45,
      hue: Math.random() > 0.45 ? '244, 165, 220' : '165, 216, 255',
    }));

    const pointer = { x: width * 0.5, y: height * 0.5, active: false };
    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let frameId = 0;
    const startTime = performance.now();

    const render = (now) => {
      const elapsed = (now - startTime) * 0.001;

      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#030814');
      bgGrad.addColorStop(0.55, '#071426');
      bgGrad.addColorStop(1, '#090d20');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const bloom1 = ctx.createRadialGradient(
        width * 0.65,
        height * 0.48,
        15,
        width * 0.65,
        height * 0.48,
        Math.max(width, height) * 0.6
      );
      bloom1.addColorStop(0, 'rgba(168, 36, 128, 0.24)');
      bloom1.addColorStop(0.5, 'rgba(76, 29, 149, 0.12)');
      bloom1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bloom1;
      ctx.fillRect(0, 0, width, height);

      for (const p of particles) {
        if (!reducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
        }
        ctx.fillStyle = `rgba(${p.hue}, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const sorted = [...jellies].sort((a, b) => a.scale - b.scale);
      for (const j of sorted) {
        if (!reducedMotion) {
          const pulse = Math.sin(elapsed * j.pulseSpeed * 60 + j.phase);
          if (variant === 'hero') {
            j.x = j.baseX + Math.sin(elapsed * 0.55 + j.phase) * 18;
            j.y = j.baseY + Math.cos(elapsed * 0.7 + j.phase) * 14 - pulse * 5;
            j.angle = j.targetAngle + Math.sin(elapsed * 0.45 + j.phase) * 0.07;
          } else {
            const thrust = Math.max(0.25, 0.85 - pulse * 0.65);
            const speed = (j.isHero ? 0.25 : 0.4) * thrust;
            j.x += Math.sin(j.angle) * speed + j.vx * 0.35;
            j.y -= Math.cos(j.angle) * speed - j.vy * 0.25;
            j.targetAngle += Math.sin(elapsed * 0.4 + j.phase) * 0.004;
            if (pointer.active) {
              const dx = j.x - pointer.x;
              const dy = j.y - pointer.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 180 && dist > 1) {
                j.x += (dx / dist) * 0.35;
                j.y += (dy / dist) * 0.35;
              }
            }
            j.angle += (j.targetAngle - j.angle) * 0.02;

            const pad = j.bellRadius * 3.5;
            if (j.y < -pad) j.y = height + pad * 0.6;
            if (j.y > height + pad) j.y = -pad * 0.6;
            if (j.x < -pad) j.x = width + pad * 0.6;
            if (j.x > width + pad) j.x = -pad * 0.6;
          }
        }
        drawJellyfish(ctx, j, elapsed);
      }

      if (!reducedMotion) {
        frameId = requestAnimationFrame(render);
      }
    };

    frameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [variant]);

  const positioning = variant === 'hero' ? 'absolute inset-0' : 'fixed inset-0';

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`${positioning} w-full h-full pointer-events-none ${className}`}
    />
  );
};

export default JellyfishCanvas;

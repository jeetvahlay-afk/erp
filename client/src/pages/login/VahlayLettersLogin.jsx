import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import VahlayLetters3DScene from '../../components/VahlayLetters3DScene';
import { useLoginForm } from './useLoginForm';

const VahlayLettersLogin = () => {
  const {
    identifier,
    setIdentifier,
    password,
    setPassword,
    remember,
    setRemember,
    showPassword,
    setShowPassword,
    error,
    errorTrigger,
    isLoading,
    handleSubmit,
    runawayProps,
  } = useLoginForm();

  const [passwordFocused, setPasswordFocused] = useState(false);
  const bgCanvasRef = useRef(null);

  const bothClosed = passwordFocused && !showPassword;
  const oneEyeOpen = showPassword;

  // Living full-screen aurora + floating luminous particles reacting to pointer
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    const pointer = { x: width / 2, y: height / 2, tx: width / 2, ty: height / 2 };

    const colors = ['#ef4444', '#f43f5e', '#fb7185', '#f97316', '#fca5a5'];
    const particles = Array.from({ length: 42 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 2 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 0.45,
      vy: -0.25 - Math.random() * 0.45,
      color: colors[i % colors.length],
      alpha: 0.25 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
    }));

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    const onMove = (e) => {
      pointer.tx = e.clientX;
      pointer.ty = e.clientY;
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });

    let rafId = 0;
    let t = 0;

    const render = () => {
      rafId = requestAnimationFrame(render);
      t += 0.016;

      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;

      ctx.clearRect(0, 0, width, height);

      // Soft cursor-following crimson aurora glow
      const glow = ctx.createRadialGradient(pointer.x, pointer.y, 20, pointer.x, pointer.y, 420);
      glow.addColorStop(0, 'rgba(239, 68, 68, 0.28)');
      glow.addColorStop(0.5, 'rgba(244, 63, 94, 0.14)');
      glow.addColorStop(1, 'rgba(26, 5, 10, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Drifting glowing bokeh particles + subtle constellation links
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx + Math.sin(t + p.phase) * 0.22;
        p.y += p.vy;

        if (p.y < -20) {
          p.y = height + 20;
          p.x = Math.random() * width;
        }
        if (p.x < -20) p.x = width + 20;
        if (p.x > width + 20) p.x = -20;

        const pulse = 0.75 + Math.sin(t * 2 + p.phase) * 0.25;
        ctx.save();
        ctx.globalAlpha = p.alpha * pulse;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Connect nearby particles gently
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dist = Math.hypot(p.x - q.x, p.y - q.y);
          if (dist < 120) {
            ctx.save();
            ctx.globalAlpha = (1 - dist / 120) * 0.14;
            ctx.strokeStyle = '#fda4af';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    };

    render();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <main
      style={{ colorScheme: 'light' }}
      className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-[#1a050a] via-[#450a0a] to-[#7f1d1d]"
    >
      <style>{`
        @keyframes auroraDriftA {
          0%, 100% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(60px, 35px) scale(1.12); }
        }
        @keyframes auroraDriftB {
          0%, 100% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(-55px, -40px) scale(1.14); }
        }
        @keyframes ringOrbit {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .aurora-a { animation: auroraDriftA 14s ease-in-out infinite; }
        .aurora-b { animation: auroraDriftB 17s ease-in-out infinite; }
        .aurora-ring { animation: ringOrbit 32s linear infinite; }
      `}</style>

      {/* Drifting Aurora Mesh Blobs */}
      <div
        aria-hidden="true"
        className="aurora-a pointer-events-none absolute -top-28 -left-28 w-[520px] h-[520px] rounded-full bg-[#ef4444]/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="aurora-b pointer-events-none absolute -bottom-28 -right-28 w-[520px] h-[520px] rounded-full bg-[#f43f5e]/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="aurora-a pointer-events-none absolute top-1/3 right-1/4 w-[360px] h-[360px] rounded-full bg-[#f97316]/20 blur-3xl"
      />

      {/* Subtle Rotating Geometric Orbital Ring */}
      <div
        aria-hidden="true"
        className="aurora-ring pointer-events-none absolute w-[780px] h-[780px] rounded-full border border-dashed border-white/10"
      />

      {/* Full-Viewport Interactive Particle + Cursor Glow Canvas */}
      <canvas
        ref={bgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full"
      />

      {/* Top-to-Bottom 3D Letters + White Form Card */}
      <section
        aria-label="ERP Sign In"
        style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
        className="relative z-10 w-full max-w-[580px] rounded-[28px] overflow-hidden shadow-[0_32px_90px_-18px_rgba(2,6,23,0.75)] border border-white/25 flex flex-col"
      >
        {/* Top 3D WebGL V-A-H-L-A-Y Sculpted Red Letter Stage */}
        <div className="relative h-[200px] sm:h-[220px] bg-gradient-to-r from-[#09050a] via-[#1c060c] to-[#360812] select-none">
          <VahlayLetters3DScene
            bothClosed={bothClosed}
            oneEyeOpen={oneEyeOpen}
            hasError={Boolean(error)}
            errorTrigger={errorTrigger}
          />

          {/* Curved White Wave Transition */}
          <svg
            viewBox="0 0 600 40"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute bottom-0 left-0 w-full h-6 pointer-events-none"
          >
            <path d="M0 22 C160 44 420 -4 600 20 L600 40 L0 40 Z" fill="#ffffff" />
          </svg>
        </div>

        {/* Bottom White Login Form */}
        <div
          style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
          className="flex flex-col justify-center px-6 py-7 sm:px-10 sm:py-8"
        >
          <div className="w-full max-w-[360px] mx-auto">
            <div className="flex items-center justify-center gap-2 mb-3">
              <img
                src="/media/brand/auth-logo.svg"
                alt="TeamHub ERP"
                className="h-6 w-auto object-contain select-none"
              />
              <span style={{ color: '#0f172a' }} className="text-xs font-bold tracking-wide">
                TeamHub ERP
              </span>
            </div>

            <h1 style={{ color: '#0f172a' }} className="text-[24px] font-bold tracking-tight text-center mb-5">
              Sign In
            </h1>

            {error && (
              <div
                className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium text-center"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Email or Username
                </label>
                <input
                  type="text"
                  name="identifier"
                  autoComplete="username email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your email or ID"
                  className="w-full rounded-xl bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#dc2626] focus:bg-white focus:ring-2 focus:ring-[#dc2626]/20 px-3.5 py-2.5 text-sm text-[#0f172a] placeholder-[#94a3b8] outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setPasswordFocused(false)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#dc2626] focus:bg-white focus:ring-2 focus:ring-[#dc2626]/20 px-3.5 py-2.5 pr-10 text-sm text-[#0f172a] placeholder-[#94a3b8] outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748b] hover:text-[#0f172a] cursor-pointer p-1"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#64748b] pt-0.5 select-none">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#dc2626] cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[#475569] hover:text-[#dc2626] font-medium transition-colors"
                >
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                {...runawayProps}
                className="w-full rounded-full bg-[#b91c1c] hover:bg-[#991b1b] active:bg-[#7f1d1d] text-white font-semibold text-sm py-3 px-5 transition-all duration-150 flex items-center justify-center cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed shadow-[0_10px_24px_-10px_rgba(185,28,28,0.55)]"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="animate-spin mr-2" size={16} />
                    <span>Signing in…</span>
                  </>
                ) : (
                  'Sign In'
                )}
              </button>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
};

export default VahlayLettersLogin;

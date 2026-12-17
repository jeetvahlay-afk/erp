import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useLoginForm } from './useLoginForm';

const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

const SkyYetiLogin = () => {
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
  } = useLoginForm();

  const stageRef = useRef(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [helloActive, setHelloActive] = useState(true);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [isBlinking, setIsBlinking] = useState(false);
  const [shake, setShake] = useState(false);

  // Landing "Hello!" wave greeting for 4.2s, replayable on hover/focus
  useEffect(() => {
    const t = setTimeout(() => setHelloActive(false), 4200);
    return () => clearTimeout(t);
  }, []);

  // Natural periodic eye blink every ~4 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 160);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // Track cursor across the whole viewport for 3D tilt + eye movement
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clamp((e.clientX - cx) / (window.innerWidth * 0.42), -1, 1);
      const dy = clamp((e.clientY - cy) / (window.innerHeight * 0.42), -1, 1);
      setLook({ x: dx, y: dy });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  useEffect(() => {
    if (!errorTrigger) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 620);
    return () => clearTimeout(t);
  }, [errorTrigger]);

  // Derived states: hide eyes on password focus, peek when showPassword is on
  const hidingEyes = passwordFocused && !showPassword;
  const peeking = passwordFocused && showPassword;

  // 3D perspective stage tilt + parallax
  const tiltY = hidingEyes ? 0 : look.x * 10;
  const tiltX = hidingEyes ? 4 : -look.y * 7;
  const panX = hidingEyes ? 0 : look.x * -10;
  const panY = hidingEyes ? 0 : look.y * -8;

  // Pixel-locked eye pupil movement inside 864x1152 coordinate space
  const pupilX = hidingEyes ? 0 : look.x * 11;
  const pupilY = hidingEyes ? 4 : look.y * 9;

  return (
    <main className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-gradient-to-b from-[#9fd2f6] via-[#c6e5fa] to-[#e4f3fd]">
      <style>{`
        @keyframes skyCloudDrift {
          0%, 100% { transform: translateX(0px) translateY(0px); }
          50% { transform: translateX(26px) translateY(-6px); }
        }
        @keyframes yetiBreathe {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-5px) scale(1.012); }
        }
        @keyframes yetiHelloBounce {
          0% { transform: translateY(10px) rotate(-2deg) scale(0.98); }
          25% { transform: translateY(-8px) rotate(2.5deg) scale(1.02); }
          50% { transform: translateY(0px) rotate(-2deg) scale(1.01); }
          75% { transform: translateY(-5px) rotate(1.8deg) scale(1.015); }
          100% { transform: translateY(0px) rotate(0deg) scale(1); }
        }
        @keyframes helloBubblePop {
          0% { opacity: 0; transform: translateY(10px) scale(0.85); }
          15% { opacity: 1; transform: translateY(0px) scale(1.03); }
          85% { opacity: 1; transform: translateY(-2px) scale(1); }
          100% { opacity: 0; transform: translateY(-8px) scale(0.95); }
        }
        @keyframes yetiErrorShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px) rotate(-2deg); }
          40% { transform: translateX(8px) rotate(2deg); }
          60% { transform: translateX(-5px) rotate(-1deg); }
          80% { transform: translateX(5px) rotate(1deg); }
        }
        .sky-cloud-1 { animation: skyCloudDrift 16s ease-in-out infinite; }
        .sky-cloud-2 { animation: skyCloudDrift 22s ease-in-out infinite reverse; }
        .yeti-breathe { animation: yetiBreathe 4.2s ease-in-out infinite; }
        .yeti-hello { animation: yetiHelloBounce 1.8s ease-in-out 2; }
        .hello-bubble { animation: helloBubblePop 4.1s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .yeti-shake { animation: yetiErrorShake 0.55s ease-in-out; }
      `}</style>

      {/* Ambient Sky Blue Clouds */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="sky-cloud-1 absolute -top-16 -left-20 w-[420px] h-[180px] rounded-full bg-white/65 blur-2xl" />
        <div className="sky-cloud-2 absolute top-10 right-[-60px] w-[520px] h-[220px] rounded-full bg-white/75 blur-2xl" />
        <div className="sky-cloud-1 absolute bottom-[-50px] left-1/4 w-[480px] h-[190px] rounded-full bg-white/70 blur-2xl" />
      </div>

      {/* Main White Split Card */}
      <section
        aria-label="ERP Sign In"
        className="relative z-10 w-full max-w-[940px] rounded-[26px] bg-white/95 backdrop-blur-md p-3 sm:p-3.5 shadow-[0_28px_70px_-18px_rgba(14,74,122,0.28)] border border-white grid grid-cols-1 md:grid-cols-12 items-stretch"
      >
        {/* Left Column: 3D Interactive Sky Yeti Stage */}
        <div
          ref={stageRef}
          onMouseEnter={() => setHelloActive(true)}
          style={{ perspective: '950px' }}
          className="relative hidden md:flex md:col-span-6 min-h-[480px] rounded-[20px] overflow-hidden bg-[#8cc8f2] select-none flex-col justify-end"
        >
          {/* 3D Tilting Container holding both the 3D Yeti Image AND locked SVG Eye/Paw Overlay */}
          <div
            className={`absolute inset-0 transition-transform duration-200 ease-out ${
              shake ? 'yeti-shake' : helloActive ? 'yeti-hello' : 'yeti-breathe'
            }`}
            style={{
              transform: `rotateX(${tiltX}deg) rotateY(${tiltY}deg) scale(1.1) translate3d(${panX}px, ${panY}px, 0)`,
              transformStyle: 'preserve-3d',
            }}
          >
            {/* 3D Pixar-Rendered Yeti */}
            <img
              src="/media/login/sky-yeti-3d.jpg"
              alt="3D Sky Yeti Mascot"
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />

            {/* Precision-locked 864x1152 Overlay: Live Tracking Eyes + Blink + Hide/Unhide 3D Paws */}
            <svg
              viewBox="0 0 864 1152"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <defs>
                <radialGradient id="yetiIrisGrad" cx="42%" cy="38%" r="60%">
                  <stop offset="0%" stopColor="#2c1d18" />
                  <stop offset="60%" stopColor="#140d0b" />
                  <stop offset="100%" stopColor="#070505" />
                </radialGradient>
                <radialGradient id="pawBlueGrad" cx="45%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#a7d8fa" />
                  <stop offset="65%" stopColor="#6eb2e6" />
                  <stop offset="100%" stopColor="#468ac4" />
                </radialGradient>
                <radialGradient id="pawFurGrad" cx="50%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="70%" stopColor="#eaf2fa" />
                  <stop offset="100%" stopColor="#c5d9eb" />
                </radialGradient>
                <clipPath id="leftEyeSocket">
                  <ellipse cx="402" cy="417" rx="34" ry="33" />
                </clipPath>
                <clipPath id="rightEyeSocket">
                  <ellipse cx="517" cy="424" rx="34" ry="33" />
                </clipPath>
              </defs>

              {/* Left Eye (tracks cursor + blinks) */}
              <g clipPath="url(#leftEyeSocket)">
                <ellipse cx="402" cy="417" rx="35" ry="34" fill="#f3f6fb" />
                <g
                  style={{
                    transform: `translate(${pupilX}px, ${pupilY}px)`,
                    transition: 'transform 90ms ease-out',
                  }}
                >
                  <circle cx="402" cy="417" r="24" fill="url(#yetiIrisGrad)" />
                  <circle cx="402" cy="417" r="13" fill="#050404" />
                  {/* Glossy 3D Catchlights */}
                  <circle cx="394" cy="408" r="6.5" fill="#ffffff" opacity="0.95" />
                  <circle cx="411" cy="425" r="3" fill="#ffffff" opacity="0.7" />
                </g>
                {/* Upper Blinking Eyelid */}
                <rect
                  x="362"
                  y="378"
                  width="80"
                  height={isBlinking || hidingEyes ? 76 : 0}
                  rx="16"
                  fill="#78b4e3"
                  style={{ transition: 'height 120ms ease-in-out' }}
                />
              </g>

              {/* Right Eye (tracks cursor + blinks) */}
              <g clipPath="url(#rightEyeSocket)">
                <ellipse cx="517" cy="424" rx="35" ry="34" fill="#f3f6fb" />
                <g
                  style={{
                    transform: `translate(${pupilX}px, ${pupilY}px)`,
                    transition: 'transform 90ms ease-out',
                  }}
                >
                  <circle cx="517" cy="424" r="24" fill="url(#yetiIrisGrad)" />
                  <circle cx="517" cy="424" r="13" fill="#050404" />
                  {/* Glossy 3D Catchlights */}
                  <circle cx="509" cy="415" r="6.5" fill="#ffffff" opacity="0.95" />
                  <circle cx="526" cy="432" r="3" fill="#ffffff" opacity="0.7" />
                </g>
                {/* Upper Blinking Eyelid */}
                <rect
                  x="477"
                  y="385"
                  width="80"
                  height={isBlinking || hidingEyes ? 76 : 0}
                  rx="16"
                  fill="#78b4e3"
                  style={{ transition: 'height 120ms ease-in-out' }}
                />
              </g>

              {/* 3D Fluffy Paws: Hide Eyes on Password Focus, Lower to Peek on Show Password */}
              {/* Left Covering Paw */}
              <g
                style={{
                  transform: hidingEyes
                    ? 'translate(0px, 0px) rotate(0deg)'
                    : peeking
                    ? 'translate(-10px, 52px) rotate(-8deg)'
                    : 'translate(-55px, 240px) rotate(-18deg)',
                  opacity: hidingEyes || peeking ? 1 : 0,
                  transformOrigin: '390px 440px',
                  transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                }}
              >
                {/* Soft Shadow on Face */}
                <ellipse cx="395" cy="435" rx="56" ry="48" fill="#0c2842" opacity="0.22" />
                {/* Fluffy White Forearm */}
                <path
                  d="M325 560 C335 495 352 448 394 446 C432 446 446 490 442 560 Z"
                  fill="url(#pawFurGrad)"
                />
                {/* Sky-Blue 3D Palm + Fingers covering Left Eye */}
                <ellipse cx="396" cy="434" rx="46" ry="42" fill="url(#pawBlueGrad)" />
                <ellipse cx="364" cy="396" rx="13" ry="22" transform="rotate(-14 364 396)" fill="url(#pawBlueGrad)" />
                <ellipse cx="388" cy="388" rx="13" ry="24" transform="rotate(-3 388 388)" fill="url(#pawBlueGrad)" />
                <ellipse cx="412" cy="390" rx="13" ry="24" transform="rotate(8 412 390)" fill="url(#pawBlueGrad)" />
                <ellipse cx="432" cy="404" rx="12" ry="20" transform="rotate(22 432 404)" fill="url(#pawBlueGrad)" />
              </g>

              {/* Right Covering Paw */}
              <g
                style={{
                  transform: hidingEyes
                    ? 'translate(0px, 0px) rotate(0deg)'
                    : peeking
                    ? 'translate(16px, 88px) rotate(12deg)'
                    : 'translate(55px, 240px) rotate(18deg)',
                  opacity: hidingEyes || peeking ? 1 : 0,
                  transformOrigin: '525px 440px',
                  transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                }}
              >
                {/* Soft Shadow on Face */}
                <ellipse cx="525" cy="438" rx="56" ry="48" fill="#0c2842" opacity="0.22" />
                {/* Fluffy White Forearm */}
                <path
                  d="M478 560 C474 490 488 448 526 446 C568 448 585 495 595 560 Z"
                  fill="url(#pawFurGrad)"
                />
                {/* Sky-Blue 3D Palm + Fingers covering Right Eye */}
                <ellipse cx="524" cy="436" rx="46" ry="42" fill="url(#pawBlueGrad)" />
                <ellipse cx="488" cy="406" rx="12" ry="20" transform="rotate(-22 488 406)" fill="url(#pawBlueGrad)" />
                <ellipse cx="508" cy="392" rx="13" ry="24" transform="rotate(-8 508 392)" fill="url(#pawBlueGrad)" />
                <ellipse cx="532" cy="390" rx="13" ry="24" transform="rotate(3 532 390)" fill="url(#pawBlueGrad)" />
                <ellipse cx="556" cy="398" rx="13" ry="22" transform="rotate(14 556 398)" fill="url(#pawBlueGrad)" />
              </g>
            </svg>
          </div>

          {/* Floating "Hello!" Speech Pill on Landing / Hover */}
          {helloActive && (
            <div
              key="hello-bubble"
              className="hello-bubble relative z-20 self-start ml-6 mb-auto mt-6 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-[#bae0fb] shadow-[0_8px_20px_-6px_rgba(14,74,122,0.3)] text-xs font-bold text-[#0f172a] flex items-center gap-1.5"
            >
              <span>Hello!</span>
              <span className="text-sm leading-none">👋</span>
            </div>
          )}

          {/* Bottom Gradient Overlay */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#082032]/35 via-transparent to-[#38bdf8]/10"
          />
        </div>

        {/* Right Column: Clean Minimal White Login Form */}
        <div className="md:col-span-6 flex flex-col justify-center px-6 py-9 sm:px-12 sm:py-12">
          <div className="w-full max-w-[330px] mx-auto">
            {/* Top Brand Badge */}
            <div className="flex flex-col items-center text-center mb-6">
              <div className="w-10 h-10 rounded-full bg-[#e6f3fd] border border-[#bae0fb] flex items-center justify-center mb-2 shadow-xs">
                <img
                  src="/media/brand/auth-logo.svg"
                  alt="TeamHub ERP"
                  className="h-5 w-auto object-contain select-none"
                />
              </div>
              <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-[#0f172a]">
                TEAMHUB ERP
              </span>
            </div>

            <div className="text-center mb-6">
              <h1 className="text-[24px] font-black tracking-tight text-[#0f172a] uppercase">
                WELCOME BACK
              </h1>
            </div>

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
                  onFocus={() => setHelloActive(true)}
                  placeholder="Enter your email"
                  className="w-full rounded-xl bg-[#f1f5f9] border border-transparent focus:border-[#38bdf8] focus:bg-white focus:ring-2 focus:ring-[#38bdf8]/25 px-3.5 py-2.5 text-sm text-[#0f172a] placeholder-[#94a3b8] outline-none transition-all"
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
                    className="w-full rounded-xl bg-[#f1f5f9] border border-transparent focus:border-[#38bdf8] focus:bg-white focus:ring-2 focus:ring-[#38bdf8]/25 px-3.5 py-2.5 pr-10 text-sm text-[#0f172a] placeholder-[#94a3b8] outline-none transition-all"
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
                    className="w-3.5 h-3.5 rounded accent-[#0284c7] cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[#475569] hover:text-[#0284c7] font-medium transition-colors"
                >
                  Forgot Password
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-xl bg-[#090d16] hover:bg-[#1e293b] active:bg-black text-white font-semibold text-sm py-3 px-5 transition-all duration-150 flex items-center justify-center cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed shadow-[0_10px_24px_-10px_rgba(9,13,22,0.55)]"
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

export default SkyYetiLogin;

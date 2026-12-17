import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import SkyYeti3DScene from '../../components/SkyYeti3DScene';
import { useLoginForm } from './useLoginForm';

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
    runawayProps,
  } = useLoginForm();

  const [helloActive, setHelloActive] = useState(true);
  const [passwordFocused, setPasswordFocused] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setHelloActive(false), 4200);
    return () => clearTimeout(t);
  }, []);

  const hidingEyes = passwordFocused && !showPassword;
  const peeking = showPassword;

  return (
    <main
      style={{ colorScheme: 'light' }}
      className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-gradient-to-b from-[#9fd2f6] via-[#c6e5fa] to-[#e4f3fd]"
    >
      <style>{`
        @keyframes skyCloudDrift {
          0%, 100% { transform: translateX(0px) translateY(0px); }
          50% { transform: translateX(26px) translateY(-6px); }
        }
        @keyframes helloBubblePop {
          0% { opacity: 0; transform: translateY(10px) scale(0.85); }
          15% { opacity: 1; transform: translateY(0px) scale(1.03); }
          85% { opacity: 1; transform: translateY(-2px) scale(1); }
          100% { opacity: 0; transform: translateY(-8px) scale(0.95); }
        }
        .sky-cloud-1 { animation: skyCloudDrift 16s ease-in-out infinite; }
        .sky-cloud-2 { animation: skyCloudDrift 22s ease-in-out infinite reverse; }
        .hello-bubble { animation: helloBubblePop 4.1s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
      `}</style>

      {/* Ambient Sky Blue Clouds */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="sky-cloud-1 absolute -top-16 -left-20 w-[420px] h-[180px] rounded-full bg-white/65 blur-2xl" />
        <div className="sky-cloud-2 absolute top-10 right-[-60px] w-[520px] h-[220px] rounded-full bg-white/75 blur-2xl" />
        <div className="sky-cloud-1 absolute bottom-[-50px] left-1/4 w-[480px] h-[190px] rounded-full bg-white/70 blur-2xl" />
      </div>

      {/* Bottom Wavy Sky Horizon */}
      <svg
        viewBox="0 0 1440 180"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-full h-28 sm:h-36 opacity-80"
      >
        <path
          d="M0 96 C260 156 520 26 820 96 C1080 156 1280 54 1440 88 L1440 180 L0 180 Z"
          fill="#ffffff"
          fillOpacity="0.65"
        />
      </svg>

      {/* Main White Split Card (Flipped: Form Left, 3D Yeti Right) */}
      <section
        aria-label="ERP Sign In"
        style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
        className="relative z-10 w-full max-w-[940px] rounded-[26px] p-3 sm:p-3.5 shadow-[0_28px_70px_-18px_rgba(14,74,122,0.28)] border border-white grid grid-cols-1 md:grid-cols-12 items-stretch"
      >
        {/* Left Column: Clean Minimal White Login Form */}
        <div
          style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
          className="md:col-span-6 flex flex-col justify-center px-6 py-9 sm:px-12 sm:py-12"
        >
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
              <span style={{ color: '#0f172a' }} className="text-[10px] font-bold tracking-[0.18em] uppercase">
                TEAMHUB ERP
              </span>
            </div>

            <div className="text-center mb-6">
              <h1 style={{ color: '#0f172a' }} className="text-[24px] font-black tracking-tight uppercase">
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
                {...runawayProps}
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

        {/* Right Column: Real-Time 3D WebGL Yeti Doll */}
        <div
          onMouseEnter={() => setHelloActive(true)}
          className="relative hidden md:block md:col-span-6 min-h-[480px] rounded-[20px] overflow-hidden bg-[#8ac9f4] select-none"
        >
          <SkyYeti3DScene
            hidingEyes={hidingEyes}
            peeking={peeking}
            helloActive={helloActive}
            hasError={Boolean(error)}
            errorTrigger={errorTrigger}
          />

          {/* Floating "Hello!" Pill on Landing / Hover */}
          {helloActive && !hidingEyes && (
            <div
              key="hello-bubble"
              className="hello-bubble absolute top-5 right-5 z-20 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-[#bae0fb] shadow-sm text-xs font-bold text-[#0f172a] flex items-center gap-1.5 pointer-events-none"
            >
              <span>Hello!</span>
              <span className="text-sm leading-none">👋</span>
            </div>
          )}
        </div>
      </section>
    </main>
  );
};

export default SkyYetiLogin;

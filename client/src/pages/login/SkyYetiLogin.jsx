import { useState } from 'react';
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

  const [passwordFocused, setPasswordFocused] = useState(false);
  const [cardSide, setCardSide] = useState('left');

  const hidingEyes = passwordFocused && !showPassword;
  const peeking = showPassword;

  return (
    <main
      style={{ colorScheme: 'light' }}
      className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-[#0c4a6e]"
    >
      {/* Full-Viewport Interactive 3D Liquid Glass Rainbow Background */}
      <div className="fixed inset-0 z-0">
        <SkyYeti3DScene
          hidingEyes={hidingEyes}
          peeking={peeking}
          hasError={Boolean(error)}
          errorTrigger={errorTrigger}
          onSwapSide={setCardSide}
        />
      </div>

      {/* Sliding Frosted Glass Sign In Card (Swaps Left <-> Right with the Orb!) */}
      <div className="relative z-10 w-full max-w-[940px] flex items-center pointer-events-none">
        <section
          aria-label="ERP Sign In"
          style={{ backgroundColor: 'rgba(255, 255, 255, 0.92)', color: '#0f172a' }}
          className={`w-full md:w-[460px] rounded-[28px] backdrop-blur-xl px-7 py-9 sm:px-11 sm:py-12 shadow-[0_28px_70px_-18px_rgba(2,13,36,0.45)] border border-white/75 pointer-events-auto transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            cardSide === 'right' ? 'md:translate-x-[480px]' : 'md:translate-x-0'
          }`}
        >
          <div className="w-full max-w-[330px] mx-auto">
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
        </section>
      </div>
    </main>
  );
};

export default SkyYetiLogin;

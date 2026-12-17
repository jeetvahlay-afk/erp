import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useLoginForm } from './useLoginForm';

const JellyfishLogin = () => {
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
    isLoading,
    handleSubmit,
    runawayProps,
  } = useLoginForm();

  return (
    <main className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-[#030814]">
      <video
        src="/media/login/jellyfish-bg.mp4"
        autoPlay
        loop
        muted
        playsInline
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-[#030814]/40 via-transparent to-[#2e0724]/35 pointer-events-none"
      />

      <style>{`
        .jelly-auth-input {
          width: 100%;
          background: rgba(255, 255, 255, 0.72);
          border: 1px solid rgba(255, 255, 255, 0.85);
          border-radius: 9999px;
          padding: 11px 18px;
          font-size: 13.5px;
          color: #1f1630;
          outline: none;
          transition: background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
          box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04);
        }
        .jelly-auth-input::placeholder {
          color: #7c6f89;
          font-weight: 400;
        }
        .jelly-auth-input:focus {
          background: rgba(255, 255, 255, 0.94);
          border-color: #9d2770;
          box-shadow: 0 0 0 3px rgba(157, 39, 112, 0.16);
        }
        .jelly-auth-input:-webkit-autofill,
        .jelly-auth-input:-webkit-autofill:hover,
        .jelly-auth-input:-webkit-autofill:focus {
          -webkit-box-shadow: 0 0 0 1000px rgba(247, 242, 248, 0.95) inset !important;
          -webkit-text-fill-color: #1f1630 !important;
        }
      `}</style>

      {/* Outer Glass Frame */}
      <section
        aria-label="ERP Sign In"
        className="relative z-10 w-full max-w-[920px] rounded-[28px] overflow-hidden border border-white/45 shadow-[0_28px_80px_-16px_rgba(3,7,20,0.8)] grid grid-cols-1 md:grid-cols-12 items-stretch"
      >
        {/* Left Column: Frosted Lavender-White Glass Panel */}
        <div className="md:col-span-6 bg-gradient-to-br from-white/70 via-[#f3e8f6]/65 to-[#e9d8f4]/60 backdrop-blur-2xl flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-11">
          <div className="w-full max-w-[320px] mx-auto">
            <div className="flex items-center gap-2.5 mb-5">
              <img
                src="/media/brand/auth-logo.svg"
                alt="TeamHub ERP"
                className="h-7 w-auto object-contain select-none"
              />
              <span className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#6e1c52]/85">
                TeamHub ERP
              </span>
            </div>

            <h1 className="text-[22px] sm:text-2xl font-bold text-[#1f1630] tracking-tight mb-6">
              Sign In
            </h1>

            {error && (
              <div
                className="mb-4 px-4 py-2.5 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-[#881337] text-xs font-medium text-center"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
              <div>
                <input
                  type="text"
                  name="identifier"
                  autoComplete="username email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Email, username, or Assessment ID"
                  className="jelly-auth-input"
                />
              </div>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="jelly-auth-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6f617e] hover:text-[#1f1630] focus:outline-none cursor-pointer p-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <div className="flex items-center justify-between text-[11.5px] text-[#4c3f59] pt-0.5 pb-1 select-none">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#7d1559] cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[#5b4d69] hover:text-[#7d1559] font-medium transition-colors"
                >
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                {...runawayProps}
                className="w-full rounded-full bg-[#7d1559] hover:bg-[#671049] active:bg-[#540b3b] text-white font-semibold text-sm py-3 px-5 transition-all duration-150 flex items-center justify-center cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed shadow-[0_10px_24px_-8px_rgba(125,21,89,0.65)]"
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

        {/* Right Column: Clear Dark Ocean Showcase Window with Live Jellyfish Video */}
        <div className="hidden md:flex md:col-span-6 p-3.5 bg-white/45 backdrop-blur-xl">
          <div className="relative w-full min-h-[430px] rounded-[20px] overflow-hidden bg-[#030814] border border-white/25 flex flex-col justify-between p-5 select-none shadow-inner">
            <video
              src="/media/login/jellyfish-bg.mp4"
              autoPlay
              loop
              muted
              playsInline
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#030814]/45 via-transparent to-[#030814]/15 pointer-events-none"
            />
          </div>
        </div>
      </section>
    </main>
  );
};

export default JellyfishLogin;

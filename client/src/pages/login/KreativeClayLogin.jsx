import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import Kreative3DScene from '../../components/Kreative3DScene';
import { useLoginForm } from './useLoginForm';

const KreativeClayLogin = () => {
  const [passwordFocused, setPasswordFocused] = useState(false);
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

  return (
    <main
      style={{ colorScheme: 'light' }}
      className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-gradient-to-br from-[#dcd7f7] via-[#e6e8ec] to-[#dbeafe]"
    >
      <style>{`
        .kreative-input {
          width: 100%;
          background: transparent;
          border: none;
          border-bottom: 1px solid #d1d5db;
          border-radius: 0;
          padding: 9px 0;
          font-size: 14px;
          color: #111827;
          outline: none;
          transition: border-color 0.16s ease;
        }
        .kreative-input:focus {
          border-bottom: 2px solid #111827;
        }
        .kreative-input::placeholder {
          color: #9ca3af;
        }
        .kreative-input:-webkit-autofill,
        .kreative-input:-webkit-autofill:hover,
        .kreative-input:-webkit-autofill:focus {
          -webkit-box-shadow: 0 0 0 1000px #ffffff inset !important;
          -webkit-text-fill-color: #111827 !important;
        }
      `}</style>

      {/* Main White Rounded Split Card */}
      <section
        aria-label="ERP Sign In"
        style={{ backgroundColor: '#faf8ff', color: '#111827' }}
        className="relative z-10 w-full max-w-[940px] rounded-[32px] p-3 sm:p-4 shadow-[0_30px_70px_-20px_rgba(91,33,182,0.22)] border border-white grid grid-cols-1 md:grid-cols-12 items-stretch"
      >
        {/* Left Column: Real-Time 3D WebGL Pastel Clay Scene */}
        <div className="relative hidden md:block md:col-span-6 min-h-[480px] rounded-[24px] overflow-hidden bg-[#eceef2] select-none">
          <Kreative3DScene
            bothClosed={passwordFocused && !showPassword}
            oneEyeOpen={showPassword}
            hasError={Boolean(error)}
            errorTrigger={errorTrigger}
          />
        </div>

        {/* Right Column: Soft Lavender-Tinted Login Form */}
        <div
          style={{ backgroundColor: '#faf8ff', color: '#111827' }}
          className="md:col-span-6 flex flex-col justify-center px-6 py-10 sm:px-12 sm:py-12 rounded-r-[24px]"
        >
          <div className="w-full max-w-[320px] mx-auto">
            {/* Top Brand Icon */}
            <div className="flex items-center justify-center gap-2 mb-5">
              <img
                src="/media/brand/auth-logo.svg"
                alt="TeamHub ERP"
                className="h-6 w-auto object-contain select-none"
              />
              <span style={{ color: '#111827' }} className="text-xs font-bold tracking-wide">
                TeamHub ERP
              </span>
            </div>

            <h1 style={{ color: '#111827' }} className="text-[26px] font-bold tracking-tight text-center mb-8">
              Welcome Back!
            </h1>

            {error && (
              <div
                className="mb-5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium text-center"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <label className="block text-[11px] font-medium text-[#6b7280] mb-0.5">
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
                  className="kreative-input"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#6b7280] mb-0.5">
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
                    className="kreative-input pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 text-[#6b7280] hover:text-[#111827] cursor-pointer p-1"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11.5px] text-[#4b5563] pt-0.5 select-none">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#111827] cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[#9ca3af] hover:text-[#111827] transition-colors"
                >
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                {...runawayProps}
                className="w-full rounded-full bg-[#111318] hover:bg-[#1f242d] active:bg-black text-white font-semibold text-sm py-3 px-5 transition-all duration-150 flex items-center justify-center cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed mt-2"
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

export default KreativeClayLogin;

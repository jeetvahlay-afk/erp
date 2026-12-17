import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import AuthCharactersIllustration from '../../components/AuthCharactersIllustration';
import { useLoginForm } from './useLoginForm';

const Login = () => {
  const [focusField, setFocusField] = useState(null);
  const [flyBurstKey, setFlyBurstKey] = useState(1);
  const {
    user,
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

  if (user) return <Navigate to="/" replace />;

  return (
    <main className="min-h-screen w-full flex items-center justify-center bg-white p-4 sm:p-8">
      {/* Inline styles to completely override browser autofill and focus-ring glitches */}
      <style>{`
        .erp-auth-input {
          width: 100% !important;
          background: transparent !important;
          border: none !important;
          border-bottom: 1px solid #d1d5db !important;
          border-radius: 0 !important;
          outline: none !important;
          box-shadow: none !important;
          padding: 10px 0 !important;
          font-size: 15px !important;
          color: #111827 !important;
          line-height: 1.5 !important;
          transition: border-color 0.15s ease !important;
        }
        .erp-auth-input:focus,
        .erp-auth-input:focus-visible {
          outline: none !important;
          box-shadow: none !important;
          border-bottom: 2px solid #2563eb !important;
        }
        .erp-auth-input::placeholder {
          color: #9ca3af !important;
          font-weight: 400 !important;
        }
        .erp-auth-input:-webkit-autofill,
        .erp-auth-input:-webkit-autofill:hover,
        .erp-auth-input:-webkit-autofill:focus,
        .erp-auth-input:-webkit-autofill:active {
          -webkit-box-shadow: 0 0 0 1000px white inset !important;
          -webkit-text-fill-color: #111827 !important;
          transition: background-color 5000s ease-in-out 0s !important;
        }
        .erp-auth-field,
        .erp-auth-field:focus,
        .erp-auth-field:focus-visible,
        .erp-auth-field:focus-within {
          outline: none !important;
          box-shadow: none !important;
        }
        @keyframes flyAcrossTop {
          0% { transform: translate(-12vw, 18px) rotate(-8deg) scale(0.8); opacity: 0; }
          15% { opacity: 1; }
          50% { transform: translate(45vw, -18px) rotate(6deg) scale(1.08); opacity: 1; }
          85% { opacity: 0.9; }
          100% { transform: translate(112vw, 14px) rotate(14deg) scale(0.85); opacity: 0; }
        }
        @keyframes sparkleTrail {
          0% { transform: translate(-10vw, 34px) scale(0.6) rotate(0deg); opacity: 0; }
          20% { opacity: 0.95; }
          55% { transform: translate(50vw, -6px) scale(1.1) rotate(180deg); opacity: 0.9; }
          100% { transform: translate(108vw, 24px) scale(0.5) rotate(360deg); opacity: 0; }
        }
        .mascot-fly-plane {
          animation: flyAcrossTop 2.3s cubic-bezier(0.25, 0.85, 0.35, 1) forwards;
        }
        .mascot-fly-spark {
          animation: sparkleTrail 2.1s cubic-bezier(0.22, 0.8, 0.35, 1) forwards;
        }
      `}</style>

      {/* Playful Flying Paper-Plane & Shapes Across the Top on Load / Tap */}
      <div
        key={flyBurstKey}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-6 z-30 h-24 overflow-hidden"
      >
        <svg
          viewBox="0 0 48 48"
          className="mascot-fly-plane absolute left-0 top-2 w-10 h-10 drop-shadow-sm"
        >
          <path d="M4 22 L44 6 L30 42 L22 26 Z" fill="#7c3aed" />
          <path d="M44 6 L22 26 L30 42 Z" fill="#5b21b6" opacity="0.4" />
        </svg>
        <svg
          viewBox="0 0 28 28"
          style={{ animationDelay: '0.14s' }}
          className="mascot-fly-spark absolute left-0 top-6 w-6 h-6"
        >
          <polygon points="14,2 17,10 26,11 19,17 21,26 14,21 7,26 9,17 2,11 11,10" fill="#f97316" />
        </svg>
        <svg
          viewBox="0 0 24 24"
          style={{ animationDelay: '0.28s' }}
          className="mascot-fly-spark absolute left-0 top-1 w-5 h-5"
        >
          <circle cx="12" cy="12" r="9" fill="#facc15" />
        </svg>
        <svg
          viewBox="0 0 36 36"
          style={{ animationDelay: '0.2s' }}
          className="mascot-fly-plane absolute left-0 top-10 w-7 h-7"
        >
          <path d="M3 16 L33 5 L22 31 L16 20 Z" fill="#2563eb" />
        </svg>
      </div>

      <div className="w-full max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-16 items-center">
        {/* Left column: Interactive Animated SVG Characters (tap to replay fly-by) */}
        <div
          onClick={() => setFlyBurstKey((k) => k + 1)}
          title="Tap characters!"
          className="flex items-center justify-center p-4 lg:p-12 order-2 md:order-1 cursor-pointer"
        >
          <AuthCharactersIllustration
            focusField={focusField}
            showPassword={showPassword}
            hasError={Boolean(error)}
            errorTrigger={errorTrigger}
            isSubmitting={isLoading}
          />
        </div>

        {/* Right column: Login Form */}
        <div className="flex flex-col items-center justify-center p-4 lg:p-12 order-1 md:order-2">
          <div className="w-full max-w-[360px] sm:max-w-[380px] flex flex-col items-center">
            {/* Spiral purple logo */}
            <div className="mb-3 flex items-center justify-center">
              <img
                src="/media/brand/auth-logo.svg"
                alt="Logo"
                className="h-9 w-auto object-contain select-none"
              />
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-[28px] font-bold text-[#111827] mb-8 text-center tracking-tight">
              Welcome Back
            </h1>

            {/* Error banner */}
            {error && (
              <div
                className="w-full mb-5 px-3.5 py-2.5 bg-red-50 border border-red-200 text-red-600 rounded-md text-xs text-center"
                role="alert"
              >
                {error}
              </div>
            )}

            <form className="w-full" onSubmit={handleSubmit} noValidate>
              {/* Email / Username Input (clean underline style) */}
              <div className="mb-6 erp-auth-field">
                <input
                  type="text"
                  name="identifier"
                  autoComplete="username email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onFocus={() => setFocusField('identifier')}
                  onBlur={() => setFocusField((prev) => (prev === 'identifier' ? null : prev))}
                  placeholder="Email, username, or Assessment ID"
                  className="erp-auth-input"
                />
              </div>

              {/* Password Input (clean underline style with eye toggle) */}
              <div className="relative mb-3 erp-auth-field flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={() => setFocusField('password')}
                  onBlur={() => setFocusField((prev) => (prev === 'password' ? null : prev))}
                  placeholder="Enter your account password"
                  className="erp-auth-input pr-8 tracking-widest"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-0 bottom-3 text-[#6b7280] hover:text-[#111827] focus:outline-none cursor-pointer p-0 bg-transparent border-0"
                  style={{ outline: 'none', boxShadow: 'none' }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {/* Remember Me and Forgot Password Row */}
              <div className="flex items-center justify-between text-[11px] sm:text-[12px] text-[#4b5563] mt-2 mb-7 select-none">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-gray-300 accent-[#2563eb] cursor-pointer"
                  />
                  <span>Remember Me</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[#4b5563] hover:text-[#2563eb] transition-colors"
                >
                  Forgot Password
                </Link>
              </div>

              {/* Submit Button (Pill shaped, Royal Blue #2563eb) */}
              <button
                type="submit"
                disabled={isLoading}
                {...runawayProps}
                className="w-full bg-[#2563eb] hover:bg-[#1d4ed8] active:bg-[#1e40af] text-white font-medium text-[14px] sm:text-[15px] py-3 px-4 rounded-full transition-all duration-150 flex items-center justify-center cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed shadow-sm hover:shadow"
                style={{ outline: 'none', boxShadow: 'none', ...runawayProps.style }}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="animate-spin mr-2" size={16} />
                    <span>Logging in…</span>
                  </>
                ) : (
                  'Login'
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
};

export default Login;
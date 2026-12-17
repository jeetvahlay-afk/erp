import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import VahlayMascot2D from '../../components/VahlayMascot2D';
import { useLoginForm } from './useLoginForm';

const SunsetMinimalLogin = () => {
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
  const [focusField, setFocusField] = useState(null);

  return (
    <main className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-8 bg-gradient-to-br from-[#fff5ee] via-[#fde8dc] to-[#fcd9c7]">
      {/* Warm orange ambient glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-24 w-96 h-96 rounded-full blur-3xl bg-[#ea580c]/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-24 -right-24 w-96 h-96 rounded-full blur-3xl bg-[#b86c5e]/25"
      />

      <section className="relative z-10 w-full max-w-[920px] rounded-[28px] bg-white/95 backdrop-blur-xl border border-[#e3aca0]/70 shadow-[0_28px_70px_-20px_rgba(184,108,94,0.35)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left Orange Vahlay 3D Animated Mascot Panel */}
        <div className="md:col-span-6 relative bg-gradient-to-br from-[#fff1e6] via-[#f9d8c6] to-[#f4bfa6] p-6 sm:p-8 flex flex-col justify-between overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-14 w-56 h-56 rounded-full border-[6px] border-[#ea580c]/20"
          />

          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <img src="/auth-logo.svg" alt="Vahlay Consulting" className="h-7 w-auto object-contain" />
              <div>
                <p className="text-xs font-extrabold tracking-wider uppercase text-[#553736]">
                  Vahlay Consulting Inc.
                </p>
                <p className="text-[10px] font-semibold tracking-widest uppercase text-[#b86c5e]">
                  People · Opportunities · Growth
                </p>
              </div>
            </div>
          </div>

          {/* Interactive 2D Animated Mascot (exact character poses from sheet) */}
          <div className="relative z-10 flex items-center justify-center my-1">
            <VahlayMascot2D
              focusField={focusField}
              showPassword={showPassword}
              hasError={Boolean(error)}
              errorTrigger={errorTrigger}
              isSubmitting={isLoading}
            />
          </div>

          <div className="relative z-10 rounded-2xl bg-white/75 backdrop-blur-md border border-[#e3aca0]/70 px-4 py-2.5 text-[11px] font-medium text-[#553736] shadow-xs flex items-center justify-between gap-2">
            <span>
              Welcome to <strong className="text-[#c2410c]">TeamHub ERP</strong>
            </span>
            <span className="text-[10px] text-[#8c6b66]">Click character to interact</span>
          </div>
        </div>

        {/* Right Orange-Themed Login Form */}
        <div className="md:col-span-6 p-7 sm:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-[330px] w-full mx-auto">
            <span className="inline-block text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-orange-50 text-[#ea580c] border border-orange-200 mb-3">
              Employee &amp; Trainee Portal
            </span>
            <h1 className="text-2xl font-bold text-[#151515] tracking-tight">Sign In</h1>
            <p className="text-xs text-[#6b5552] mt-1 mb-6">
              Enter your credentials to access your Vahlay ERP account.
            </p>

            {error && (
              <div
                className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[#b61620] text-xs font-medium text-center"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#553736] mb-1.5">
                  Email, username, or Assessment ID
                </label>
                <input
                  type="text"
                  name="identifier"
                  autoComplete="username email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onFocus={() => setFocusField('identifier')}
                  onBlur={() => setFocusField((p) => (p === 'identifier' ? null : p))}
                  placeholder="Enter your email or ID"
                  className="w-full rounded-xl bg-[#fff8f4] border border-[#e3aca0] px-3.5 py-2.5 text-sm text-[#151515] placeholder-[#9c7f79] focus:outline-none focus:border-[#ea580c] focus:bg-white focus:ring-2 focus:ring-[#ea580c]/20 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#553736] mb-1.5">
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
                    onFocus={() => setFocusField('password')}
                    onBlur={() => setFocusField((p) => (p === 'password' ? null : p))}
                    placeholder="Enter your password"
                    className="w-full rounded-xl bg-[#fff8f4] border border-[#e3aca0] px-3.5 py-2.5 pr-10 text-sm text-[#151515] placeholder-[#9c7f79] focus:outline-none focus:border-[#ea580c] focus:bg-white focus:ring-2 focus:ring-[#ea580c]/20 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8c6b66] hover:text-[#151515] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#553736] pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#ea580c] cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <Link to="/forgot-password" className="text-[#ea580c] hover:text-[#c2410c] font-semibold">
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-xl bg-gradient-to-r from-[#ea580c] to-[#c2410c] hover:from-[#dc4f07] hover:to-[#9a3412] text-white font-semibold text-sm py-3 px-4 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 shadow-md shadow-orange-900/20"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    <span>Signing in…</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
};

export default SunsetMinimalLogin;

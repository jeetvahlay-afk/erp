import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Sparkles } from 'lucide-react';
import { useLoginForm } from './useLoginForm';

const AuroraGlassLogin = () => {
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
  } = useLoginForm();

  return (
    <main className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-8 bg-[#03131a] text-slate-100">
      <style>{`
        @keyframes auroraDrift {
          0%, 100% { transform: translate3d(-4%, -3%, 0) scale(1); }
          50% { transform: translate3d(5%, 4%, 0) scale(1.08); }
        }
        .aurora-ribbon {
          animation: auroraDrift 14s ease-in-out infinite;
        }
      `}</style>

      {/* Flowing Aurora Ribbons */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="aurora-ribbon absolute -top-1/4 -left-1/4 w-[85vw] h-[75vh] rounded-full blur-[110px] opacity-45"
          style={{ background: 'radial-gradient(circle, #10b981 0%, #06b6d4 45%, transparent 75%)' }}
        />
        <div
          className="aurora-ribbon absolute -bottom-1/4 -right-1/4 w-[80vw] h-[70vh] rounded-full blur-[120px] opacity-40"
          style={{ background: 'radial-gradient(circle, #6366f1 0%, #0ea5e9 45%, transparent 75%)', animationDelay: '-6s' }}
        />
      </div>

      <section className="relative z-10 w-full max-w-[420px] rounded-3xl bg-white/10 backdrop-blur-2xl border border-white/20 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] p-7 sm:p-9">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <img src="/auth-logo.svg" alt="TeamHub ERP" className="h-7 w-auto object-contain" />
            <span className="text-xs font-bold tracking-[0.16em] uppercase text-emerald-300">
              TeamHub ERP
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full bg-emerald-400/15 text-emerald-200 border border-emerald-300/25">
            <Sparkles size={11} /> Aurora
          </span>
        </div>

        <h1 className="text-2xl font-bold text-white tracking-tight">Welcome Back</h1>
        <p className="text-xs text-slate-300 mt-1 mb-6">
          Sign in to enter your Vahlay Consulting workspace.
        </p>

        {error && (
          <div
            className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-xs text-center"
            role="alert"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold text-slate-200 mb-1.5">
              Email, Username, or Assessment ID
            </label>
            <input
              type="text"
              name="identifier"
              autoComplete="username email"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-xl bg-white/10 border border-white/20 px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25 transition"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-200 mb-1.5">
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
                placeholder="Enter your password"
                className="w-full rounded-xl bg-white/10 border border-white/20 px-4 py-2.5 pr-10 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-300 pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-emerald-400 cursor-pointer"
              />
              <span>Remember me</span>
            </label>
            <Link to="/forgot-password" className="text-emerald-300 hover:text-emerald-200 font-medium">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-sm py-3 px-4 transition flex items-center justify-center cursor-pointer disabled:opacity-70 shadow-lg shadow-emerald-950/50"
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
      </section>
    </main>
  );
};

export default AuroraGlassLogin;

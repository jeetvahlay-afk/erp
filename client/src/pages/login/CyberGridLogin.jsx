import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { useLoginForm } from './useLoginForm';

const CyberGridLogin = () => {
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
    <main className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-8 bg-[#090d16] text-slate-100">
      {/* Subtle architectural cyber grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(99, 102, 241, 0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(99, 102, 241, 0.22) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
          maskImage: 'radial-gradient(circle at center, black 35%, transparent 80%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full blur-[130px] bg-indigo-600/20"
      />

      <section className="relative z-10 w-full max-w-[440px] rounded-2xl bg-[#111827]/90 backdrop-blur-xl border border-indigo-500/30 shadow-[0_24px_70px_-15px_rgba(30,27,75,0.85)] p-7 sm:p-9">
        <div className="flex items-center justify-between pb-5 mb-6 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <img src="/auth-logo.svg" alt="TeamHub ERP" className="h-7 w-auto object-contain" />
            <div>
              <p className="text-xs font-bold tracking-wider uppercase text-white">TeamHub ERP</p>
              <p className="text-[10px] text-indigo-400 font-mono">COMMAND ACCESS</p>
            </div>
          </div>
          <ShieldCheck size={20} className="text-indigo-400" />
        </div>

        <h1 className="text-xl font-bold text-white tracking-tight">Workspace Sign In</h1>
        <p className="text-xs text-slate-400 mt-1 mb-6">
          Authenticate with your ERP email, username, or Assessment ID.
        </p>

        {error && (
          <div
            className="mb-4 px-3.5 py-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs text-center"
            role="alert"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Identifier
            </label>
            <input
              type="text"
              name="identifier"
              autoComplete="username email"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Email, username, or Assessment ID"
              className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25 transition"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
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
                placeholder="••••••••••••"
                className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-indigo-500 cursor-pointer"
              />
              <span>Keep me signed in</span>
            </label>
            <Link to="/forgot-password" className="text-indigo-400 hover:text-indigo-300 font-medium">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm py-2.5 px-4 transition flex items-center justify-center cursor-pointer disabled:opacity-70 shadow-lg shadow-indigo-950/60"
          >
            {isLoading ? (
              <>
                <Loader2 className="animate-spin mr-2" size={16} />
                <span>Authenticating…</span>
              </>
            ) : (
              'Access Workspace'
            )}
          </button>
        </form>
      </section>
    </main>
  );
};

export default CyberGridLogin;

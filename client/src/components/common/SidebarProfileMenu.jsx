import { useEffect, useRef } from 'react';
import { ChevronUp } from 'lucide-react';

const SidebarProfileMenu = ({
  user,
  initials,
  isOpen,
  onToggle,
  onClose,
  sections = [],
}) => {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        onClose?.();
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  return (
    <div
      ref={containerRef}
      className="relative p-3 shrink-0"
      style={{
        borderTop: '1px solid var(--erp-sidebar-border, rgba(255, 255, 255, 0.08))',
        backgroundColor: 'color-mix(in srgb, var(--erp-sidebar-bg, #111827) 92%, black)',
      }}
    >
      {isOpen && (
        <div
          role="menu"
          aria-label="Profile submenu"
          className="absolute bottom-full left-2.5 right-2.5 mb-2 z-50 rounded-2xl border border-white/15 bg-[#161b28] text-slate-200 shadow-2xl overflow-hidden animate-notification-pop"
        >
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 truncate">
              {user?.name || 'User'}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize bg-white/10 text-slate-200 border border-white/10 shrink-0">
              {user?.role || 'Employee'}
            </span>
          </div>

          {sections.map((section, sectionIdx) => {
            const visibleItems = (section || []).filter(Boolean);
            if (!visibleItems.length) return null;
            return (
              <div
                key={`section-${sectionIdx}`}
                className={sectionIdx > 0 ? 'border-t border-white/10 py-1' : 'py-1'}
              >
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isDanger = item.tone === 'danger';
                  return (
                    <div
                      key={item.key || item.label}
                      className="flex items-center justify-between px-1.5"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onClose?.();
                          item.onClick?.();
                        }}
                        className={`flex-1 px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer font-medium text-left transition-colors ${
                          isDanger
                            ? 'text-rose-400 hover:bg-rose-500/15 hover:text-rose-300'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {Icon && (
                            <Icon
                              size={15}
                              className={`shrink-0 ${
                                item.iconClassName || (isDanger ? 'text-rose-400' : 'text-slate-400')
                              }`}
                            />
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge !== undefined && item.badge !== null && item.badge !== 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30 shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </button>
                      {item.rightAction && (
                        <div className="pr-1 shrink-0">{item.rightAction}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex items-center gap-2.5 w-full p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left cursor-pointer transition-colors group"
        title="Account & Reminders"
      >
        <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-xs">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-white truncate group-hover:text-blue-300 transition-colors">
            {user?.name || 'User'}
          </div>
          <div className="text-[10px] text-slate-400 capitalize truncate">
            {user?.role || 'Employee'}
          </div>
        </div>
        <ChevronUp
          size={15}
          className={`text-slate-400 group-hover:text-slate-200 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
    </div>
  );
};

export default SidebarProfileMenu;

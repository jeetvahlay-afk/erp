import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SIZE_CLASSES = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
};

const PopupModal = ({
  isOpen,
  open,
  onClose,
  title,
  subtitle,
  icon = null,
  size = 'sm',
  footer = null,
  closeOnBackdrop = true,
  closeOnEscape = true,
  zIndexClass = 'z-50',
  panelClassName = '',
  children,
}) => {
  const visible = Boolean(isOpen ?? open);
  const titleId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!visible || !closeOnEscape) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, closeOnEscape]);

  if (!visible) return null;

  const widthClass = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onCloseRef.current?.();
        }
      }}
      className={`fixed inset-0 !m-0 ${zIndexClass} flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto`}
    >
      <div
        style={{ borderRadius: 'var(--erp-radius, 14px)' }}
        onClick={(event) => event.stopPropagation()}
        className={`w-full ${widthClass} bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 animate-notification-pop ${panelClassName}`}
      >
        {(title || subtitle || icon || onClose) && (
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <div
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 12%, transparent)',
                    color: 'var(--erp-primary, #2563eb)',
                  }}
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                >
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2
                    id={titleId}
                    className="text-sm font-bold text-slate-900 dark:text-white truncate"
                  >
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg cursor-pointer shrink-0 transition-colors"
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}

        <div>{children}</div>

        {footer && <div className="flex flex-wrap items-center justify-end gap-2 pt-1">{footer}</div>}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

export default PopupModal;

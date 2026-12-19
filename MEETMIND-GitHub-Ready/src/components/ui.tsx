import React, { createContext, useCallback, useContext, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

// --- Buttons ---
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';
  const sizes = size === 'sm' ? 'px-3 py-1.5 text-xs min-h-[32px]' : 'px-4 py-2 text-sm min-h-[40px]';
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[#14D6BA] text-[#031917] hover:bg-[#2CE3C9]',
    secondary: 'bg-[#102828] text-[#EEF4F3] border border-[rgba(154,204,200,0.2)] hover:bg-[#143232]',
    ghost: 'bg-transparent text-[#93ABA9] hover:text-[#EEF4F3] hover:bg-[#102828]/70',
    danger: 'bg-transparent text-[#EF4444] border border-[#EF4444]/40 hover:bg-[#EF4444]/10',
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}

// --- Form Controls ---
export function Field({
  label,
  hint,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string }) {
  return (
    <div className={className}>
      {label && <label className="block text-xs font-medium text-[#93ABA9] mb-1.5">{label}</label>}
      <input
        {...props}
        className="w-full bg-[#061313] border border-[rgba(154,204,200,0.18)] text-[#EEF4F3] placeholder:text-[#688280] rounded-lg px-3 py-2 text-sm min-h-[40px] transition-colors focus:border-[#14D6BA] disabled:opacity-60"
      />
      {hint && <p className="mt-1 text-xs text-[#688280]">{hint}</p>}
    </div>
  );
}

export function Textarea({
  label,
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <div className={className}>
      {label && <label className="block text-xs font-medium text-[#93ABA9] mb-1.5">{label}</label>}
      <textarea
        {...props}
        className="w-full bg-[#061313] border border-[rgba(154,204,200,0.18)] text-[#EEF4F3] placeholder:text-[#688280] rounded-lg px-3 py-2.5 text-sm leading-relaxed resize-y min-h-[100px] transition-colors focus:border-[#14D6BA]"
      />
    </div>
  );
}

export function Select({
  label,
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <div className={className}>
      {label && <label className="block text-xs font-medium text-[#93ABA9] mb-1.5">{label}</label>}
      <select
        {...props}
        className="w-full bg-[#061313] border border-[rgba(154,204,200,0.18)] text-[#EEF4F3] rounded-lg px-3 py-2 text-sm min-h-[40px] transition-colors focus:border-[#14D6BA]"
      >
        {children}
      </select>
    </div>
  );
}

// --- Feedback & States ---
export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#FCA5A5]"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#EF4444]" />
        <span className="break-words">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-xs font-medium text-[#EEF4F3] underline underline-offset-2 shrink-0 hover:text-[#14D6BA]"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center">
      <h3 className="text-base font-semibold text-[#EEF4F3]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#93ABA9] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5 flex justify-center gap-3 flex-wrap">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="divide-y divide-[rgba(154,204,200,0.08)]" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="py-4 flex items-center justify-between gap-4 animate-pulse">
          <div className="space-y-2 flex-1">
            <div className="h-4 w-1/3 rounded bg-[#102828]" />
            <div className="h-3 w-1/2 rounded bg-[#102828]/70" />
          </div>
          <div className="h-8 w-20 rounded-lg bg-[#102828]" />
        </div>
      ))}
    </div>
  );
}

// --- Non-blocking Confirm Dialog (replaces window.confirm for iframe safety) ---
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div className="w-full max-w-md rounded-xl bg-[#0B1E1E] border border-[rgba(154,204,200,0.2)] p-6">
        <h3 id="confirm-title" className="text-lg font-semibold text-[#EEF4F3]">
          {title}
        </h3>
        <p className="mt-2 text-sm text-[#93ABA9] leading-relaxed">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// --- Toast Notifications ---
interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
}

const ToastContext = createContext<{
  notify: (kind: ToastItem['kind'], message: string) => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const notify = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setItems((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] no-print pointer-events-none"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-[rgba(154,204,200,0.2)] bg-[#0B1E1E] px-4 py-3 text-sm text-[#EEF4F3]"
          >
            {item.kind === 'success' && <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />}
            {item.kind === 'error' && <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />}
            {item.kind === 'info' && <Info className="w-4 h-4 text-[#14D6BA] shrink-0 mt-0.5" />}
            <span className="flex-1 min-w-0 break-words">{item.message}</span>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
              className="text-[#688280] hover:text-[#EEF4F3]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

// --- Safe Markdown Renderer with Interactive [M#] Citations ---
export function MarkdownView({
  content,
  onCitationClick,
}: {
  content: string;
  onCitationClick?: (index: number) => void;
}) {
  // Replace [M1] / [M2] inline markers with safe anchor links handled internally (no raw HTML).
  const transformed = onCitationClick
    ? content.replace(/\[M(\d+)\]/g, '[[M$1]](#cite-$1)')
    : content;

  return (
    <div className="prose-meetmind">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            if (href && href.startsWith('#cite-') && onCitationClick) {
              const num = Number(href.replace('#cite-', ''));
              return (
                <button
                  type="button"
                  onClick={() => onCitationClick(num)}
                  className="inline-flex items-center font-mono text-xs text-[#14D6BA] hover:underline underline-offset-2 mx-0.5 cursor-pointer"
                >
                  {children}
                </button>
              );
            }
            const safe = href && (href.startsWith('https://') || href.startsWith('http://') || href.startsWith('mailto:'));
            return safe ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
        }}
      >
        {transformed}
      </ReactMarkdown>
    </div>
  );
}

// --- Error Boundary ---
interface EBState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, EBState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): EBState {
    return { hasError: true, message: error.message || 'An unexpected interface error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#061313] flex items-center justify-center p-6">
          <div className="max-w-lg w-full surface-panel rounded-xl p-6">
            <h2 className="text-lg font-semibold text-[#EEF4F3]">Something went wrong</h2>
            <p className="mt-2 text-sm text-[#93ABA9] break-words">{this.state.message}</p>
            <Button className="mt-5" onClick={() => window.location.reload()}>
              Reload application
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

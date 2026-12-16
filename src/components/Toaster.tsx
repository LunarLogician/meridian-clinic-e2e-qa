import {useEffect, useState} from 'react';
import {AlertCircle, CheckCircle2, Info, X} from 'lucide-react';
import {subscribeToasts, ToastMessage} from '../lib/toast';

const STYLE = {
  success: {icon: CheckCircle2, className: 'border-teal-200 bg-white text-teal-900', iconClass: 'text-teal-600'},
  error: {icon: AlertCircle, className: 'border-rose-200 bg-white text-rose-900', iconClass: 'text-rose-600'},
  info: {icon: Info, className: 'border-slate-200 bg-white text-slate-900', iconClass: 'text-slate-500'},
};

/** Shows pop-up messages in the top-right corner; each one closes itself after 6 seconds. */
export function Toaster() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(
    () =>
      subscribeToasts((toast) => {
        setToasts((list) => [...list, toast]);
        window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== toast.id)), 6000);
      }),
    []
  );

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-full max-w-sm flex-col gap-3">
      {toasts.map((t) => {
        const s = STYLE[t.kind];
        const Icon = s.icon;
        return (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            data-testid="toast"
            className={`pointer-events-auto flex items-start gap-3 rounded-[18px] border px-4 py-3 shadow-lg ${s.className}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${s.iconClass}`} aria-hidden="true" />
            <p className="flex-1 text-sm font-medium">{t.text}</p>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

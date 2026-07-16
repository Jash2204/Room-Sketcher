/**
 * Transient notification stack (import warnings, blocked placements, errors).
 */
import { useEffect } from 'react';
import { useScene } from '@ui/store';

export function Toasts() {
  const toasts = useScene((s) => s.toasts);
  const dismiss = useScene((s) => s.dismissToast);

  useEffect(() => {
    if (toasts.length === 0) return;
    const latest = toasts[toasts.length - 1]!;
    const t = setTimeout(() => dismiss(latest.id), latest.kind === 'error' ? 8000 : 4500);
    return () => clearTimeout(t);
  }, [toasts, dismiss]);

  if (toasts.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

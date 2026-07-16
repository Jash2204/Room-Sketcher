/**
 * Numeric field with click-to-type and horizontal scrub-to-edit.
 * A scrub is ONE gesture: onScrubStart / onScrub / onScrubEnd map to the
 * store's beginGesture / transient / endGesture, so it lands as a single
 * undoable command. Typed entry commits once on Enter/blur.
 */
import { useEffect, useRef, useState } from 'react';

interface NumberFieldProps {
  label: string;
  /** Current value in DISPLAY space (already unit-converted). */
  value: number;
  /** Shown after the number, e.g. "m", "°". */
  suffix?: string;
  step?: number;
  decimals?: number;
  disabled?: boolean;
  onCommit: (value: number) => void;
  onScrubStart?: () => void;
  onScrub?: (value: number) => void;
  onScrubEnd?: () => void;
  /** Free-text parser (unit strings like 5'10"); falls back to Number(). */
  parse?: (text: string) => number | null;
  format?: (value: number) => string;
}

const DRAG_THRESHOLD = 3;

export function NumberField({
  label,
  value,
  suffix,
  step = 0.01,
  decimals = 2,
  disabled = false,
  onCommit,
  onScrubStart,
  onScrub,
  onScrubEnd,
  parse,
  format,
}: NumberFieldProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{ startX: number; startValue: number; scrubbing: boolean } | null>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const fmt = format ?? ((v: number) => v.toFixed(decimals));

  const commitText = () => {
    const parsed = parse ? parse(text) : Number(text.replace(',', '.'));
    if (parsed !== null && Number.isFinite(parsed)) onCommit(parsed);
    setEditing(false);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || editing) return;
    dragRef.current = { startX: e.clientX, startValue: value, scrubbing: false };
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || disabled) return;
    const dx = e.clientX - d.startX;
    if (!d.scrubbing && Math.abs(dx) > DRAG_THRESHOLD) {
      d.scrubbing = true;
      onScrubStart?.();
    }
    if (d.scrubbing) {
      const raw = d.startValue + dx * step;
      const snapped = Math.round(raw / step) * step;
      onScrub?.(Number(snapped.toFixed(6)));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || disabled) return;
    (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    if (d.scrubbing) {
      onScrubEnd?.();
    } else {
      // Plain click → type mode.
      setText(fmt(value));
      setEditing(true);
    }
  };

  return (
    <div className={`numfield${disabled ? ' disabled' : ''}`}>
      <span className="numfield-label">{label}</span>
      {editing ? (
        <input
          ref={inputRef}
          className="numfield-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitText();
            if (e.key === 'Escape') setEditing(false);
            e.stopPropagation();
          }}
          aria-label={label}
        />
      ) : (
        <div
          className="numfield-value"
          role="spinbutton"
          aria-valuenow={value}
          aria-label={label}
          tabIndex={disabled ? -1 : 0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === 'Enter') {
              setText(fmt(value));
              setEditing(true);
            }
            if (e.key === 'ArrowUp') onCommit(Number((value + step).toFixed(6)));
            if (e.key === 'ArrowDown') onCommit(Number((value - step).toFixed(6)));
          }}
        >
          {fmt(value)}
          {suffix ? <span className="numfield-suffix">{suffix}</span> : null}
        </div>
      )}
    </div>
  );
}

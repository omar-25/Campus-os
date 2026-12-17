import { useEffect, useRef, useState, type CSSProperties } from 'react';

export type CodeStatus = 'idle' | 'busy' | 'error' | 'success';

interface CodeInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  status: CodeStatus;
  rejections: number;
  length?: number;
  disabled?: boolean;
  readOnly?: boolean;
  describedBy?: string;
}

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function CodeInput({
  id,
  value,
  onChange,
  status,
  rejections,
  length = 6,
  disabled,
  readOnly,
  describedBy,
}: CodeInputProps) {
  const row = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!rejections || reducedMotion()) return;
    row.current?.animate?.(
      [0, -10, 9, -7, 5, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 380, easing: 'ease-out' },
    );
  }, [rejections]);

  const toEnd = () => {
    const el = input.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
  };

  const active = Math.min(value.length, length - 1);

  return (
    <div ref={row} className={`code code-${status}`}>
      {Array.from({ length }, (_, i) => (
        <span
          key={i}
          className={`code-box${focused && i === active && status !== 'success' ? ' is-active' : ''}${value[i] ? ' is-filled' : ''}`}
          style={{ '--i': i } as CSSProperties}
          aria-hidden
        >
          {value[i] ? (
            <span key={value[i] + i} className="code-digit">
              {value[i]}
            </span>
          ) : (
            focused && i === active && <span className="code-caret" />
          )}
        </span>
      ))}
      <input
        ref={input}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
        onFocus={() => {
          setFocused(true);
          requestAnimationFrame(toEnd);
        }}
        onBlur={() => setFocused(false)}
        onSelect={toEnd}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        spellCheck={false}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={status === 'error'}
        aria-describedby={describedBy}
        autoFocus
      />
    </div>
  );
}

'use client';

import { Delete } from 'lucide-react';
import { cn } from '@/lib/utils';
import { keypadPad, nextKeypadValue } from '@/lib/keypad';

interface NumericKeypadProps {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  disabled?: boolean;
  /**
   * The table-number keypad has no natural use for "000" and DESIGN.md says
   * it must not show that key at all. Defaults to true (cash amounts, the
   * cash session opening amount and the payment keypad all use it).
   */
  tripleZero?: boolean;
}

// Plain digits in, plain digits out (no decimals: COP has none). Used for table numbers,
// payment amounts, cash tendered and the cash session opening amount.
// Matched to the keypad in docs/design/screens/caja-cobrar.png: quiet surface-2 keys,
// 10px radius, large tabular numerals, 52px keys (DESIGN.md "payment keypad keys").
export function NumericKeypad({ value, onChange, maxLength = 9, disabled, tripleZero = true }: NumericKeypadProps) {
  const pad = keypadPad(tripleZero);

  function press(key: string) {
    if (disabled || key === '') return;
    if (key === 'back') {
      onChange(value.slice(0, -1));
      return;
    }
    onChange(nextKeypadValue(value, key, maxLength));
  }

  return (
    <div className="grid grid-cols-3 gap-3">
      {pad.map((key, index) =>
        key === '' ? (
          <div key={index} />
        ) : (
          <button
            key={index}
            type="button"
            disabled={disabled}
            onClick={() => press(key)}
            aria-label={key === 'back' ? 'Borrar' : key}
            className={cn(
              'flex h-[52px] items-center justify-center rounded-sm bg-muted text-xl font-semibold tabular-nums text-foreground',
              'transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] active:bg-line',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              'disabled:pointer-events-none disabled:opacity-50',
            )}
          >
            {key === 'back' ? <Delete className="h-5 w-5" strokeWidth={1.75} /> : key}
          </button>
        ),
      )}
    </div>
  );
}

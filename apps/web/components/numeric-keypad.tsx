'use client';

import { Button } from '@/components/ui/button';

interface NumericKeypadProps {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  disabled?: boolean;
}

const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'] as const;

// Plain digits in, plain digits out (no decimals: COP has none). Used for table numbers,
// payment amounts, cash tendered and the cash session opening amount.
export function NumericKeypad({ value, onChange, maxLength = 9, disabled }: NumericKeypadProps) {
  function press(key: (typeof PAD)[number]) {
    if (disabled || key === '') return;
    if (key === 'back') {
      onChange(value.slice(0, -1));
      return;
    }
    if (value.length >= maxLength) return;
    const next = value === '0' ? key : `${value}${key}`;
    onChange(next);
  }

  return (
    <div className="grid grid-cols-3 gap-3">
      {PAD.map((key, index) =>
        key === '' ? (
          <div key={index} />
        ) : (
          <Button
            key={index}
            type="button"
            variant="outline"
            size="icon"
            disabled={disabled}
            onClick={() => press(key)}
            aria-label={key === 'back' ? 'Borrar' : key}
          >
            {key === 'back' ? '⌫' : key}
          </Button>
        ),
      )}
    </div>
  );
}

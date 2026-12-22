'use client';

import { useState } from 'react';
import { Delete } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface PinKeypadProps {
  onComplete: (pin: string) => void;
  disabled?: boolean;
  error?: string | null;
}

const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'] as const;

// Large on-screen keypad: the SAT has a touchscreen, no physical keyboard is assumed.
export function PinKeypad({ onComplete, disabled, error }: PinKeypadProps) {
  const [pin, setPin] = useState('');

  function press(key: (typeof PAD)[number]) {
    if (disabled || key === '') return;
    if (key === 'back') {
      setPin((current) => current.slice(0, -1));
      return;
    }
    const next = `${pin}${key}`.slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      setPin('');
      onComplete(next);
    }
  }

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex gap-3" aria-label="PIN ingresado">
        {[0, 1, 2, 3].map((position) => (
          <span
            key={position}
            className={`h-4 w-4 rounded-full border border-border ${position < pin.length ? 'bg-foreground' : 'bg-transparent'}`}
          />
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-base font-medium">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        {PAD.map((key, index) =>
          key === '' ? (
            <div key={index} />
          ) : (
            <Button
              key={index}
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => press(key)}
              aria-label={key === 'back' ? 'Borrar' : key}
              // PIN keys are 64px (DESIGN.md), not the shared Button sizes
              // (44/52/58), which is why this overrides the size classes
              // directly instead of using the `size` prop.
              className="h-16 w-16 rounded-md p-0 text-2xl font-semibold tabular-nums"
            >
              {key === 'back' ? <Delete className="h-6 w-6" strokeWidth={1.75} /> : key}
            </Button>
          ),
        )}
      </div>
    </div>
  );
}

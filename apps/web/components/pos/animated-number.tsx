'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface AnimatedNumberProps {
  /** Pre-formatted text (e.g. from formatCop / formatCopSigned). */
  children: string;
  className?: string;
}

/**
 * Wraps a formatted number (money, quantity) and replays a brief pop
 * animation whenever the text changes, so totals and quantities visibly
 * update (DESIGN.md "Motion": "quantity changes animate the number, totals
 * count briefly"). Always tabular-nums. Disabled under prefers-reduced-motion
 * via the global media query in globals.css.
 */
export function AnimatedNumber({ children, className }: AnimatedNumberProps) {
  const [animateKey, setAnimateKey] = React.useState(0);
  const previous = React.useRef(children);

  React.useEffect(() => {
    if (previous.current !== children) {
      previous.current = children;
      setAnimateKey((key) => key + 1);
    }
  }, [children]);

  return (
    <span key={animateKey} className={cn('inline-block tabular-nums animate-number-pop', className)}>
      {children}
    </span>
  );
}

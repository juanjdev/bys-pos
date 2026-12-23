'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { initialAnimatedNumberState, nextAnimatedNumberState } from './animated-number-state';

interface AnimatedNumberProps {
  /** Pre-formatted text (e.g. from formatCop / formatCopSigned). */
  children: string;
  className?: string;
}

/**
 * Wraps a formatted number (money, quantity) and replays a brief pop
 * animation whenever the text changes, so totals and quantities visibly
 * update (DESIGN.md "Motion": "quantity changes animate the number, totals
 * count briefly"). The first render never animates -- only a later value
 * change does (see animated-number-state.ts). Always tabular-nums. Disabled
 * under prefers-reduced-motion via the global media query in globals.css.
 */
export function AnimatedNumber({ children, className }: AnimatedNumberProps) {
  const [state, setState] = React.useState(() => initialAnimatedNumberState(children));

  React.useEffect(() => {
    setState((current) => nextAnimatedNumberState(current, children));
  }, [children]);

  const animate = state.key > 0;

  return (
    <span key={state.key} className={cn('inline-block tabular-nums', animate && 'animate-number-pop', className)}>
      {children}
    </span>
  );
}

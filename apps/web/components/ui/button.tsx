import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// Touch-first: generous padding and tall minimum heights (44/52/58 px) so every
// button is an easy tap target on the 1024x768 / 1366x768 kiosk screen, with no
// hover-only state. Tap feedback is a 0.97 scale on press (DESIGN.md "Motion").
//
// "default" is DESIGN.md's "primary" (filled brand-900). "danger-text" is
// wine-700 text with no fill, for low-stakes removal such as "Quitar" and
// "Vaciar". "danger" is DESIGN.md's filled danger (wine-700 fill, white text),
// for confirming a destructive action inside a dialog, such as "Anular pedido"
// — voids and other dangerous actions never get a second filled button next to
// the one primary action per view area, so "danger" and "default" never
// appear together in the same view.
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-center text-base font-semibold ' +
    'transition-[background-color,border-color,color,transform] duration-150 ease-out ' +
    'disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-brand-600',
        outline: 'border border-line bg-surface text-foreground hover:bg-muted',
        ghost: 'text-foreground hover:bg-muted',
        'danger-text': 'text-destructive hover:bg-wine-50',
        danger: 'bg-destructive text-white hover:bg-wine-700/90',
      },
      // Heights are a minimum, not a fixed height: a button with a long or
      // changing label ("Cobrar $ 1.250.000", "Esperando conexión…") wraps
      // instead of overflowing or truncating (DESIGN.md "No truncated text"),
      // and the vertical padding keeps the common single-line case at the
      // documented 44/52/58 px.
      size: {
        default: 'min-h-11 px-5 py-2 text-base', // 44px
        lg: 'min-h-[52px] px-6 py-2.5 text-lg', // 52px
        xl: 'min-h-[58px] px-7 py-3 text-xl', // 58px
        icon: 'h-11 w-11 shrink-0 whitespace-nowrap text-lg', // 44px square, never wraps (icon-only)
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

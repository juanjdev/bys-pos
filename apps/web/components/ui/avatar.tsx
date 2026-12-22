import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// Initials-only avatar (no photos in this app). Matched to the cashier picker
// in docs/design/screens/caja-ingreso-con-pin.png.
const avatarVariants = cva('inline-flex shrink-0 items-center justify-center rounded-full font-bold', {
  variants: {
    size: {
      sm: 'h-9 w-9 text-sm',
      md: 'h-14 w-14 text-xl',
      lg: 'h-16 w-16 text-2xl',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

export interface AvatarInitialsProps extends VariantProps<typeof avatarVariants> {
  /** Full name; only the initials are shown. */
  name: string;
  /** Background color (CSS color value), one per user. */
  color?: string;
  textColor?: string;
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
}

export function AvatarInitials({ name, color = 'var(--color-mustard-500)', textColor = '#ffffff', size, className }: AvatarInitialsProps) {
  return (
    <span
      className={cn(avatarVariants({ size }), className)}
      style={{ backgroundColor: color, color: textColor }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  );
}

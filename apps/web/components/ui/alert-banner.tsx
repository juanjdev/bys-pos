import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// Full tinted background, no colored left border (DESIGN.md anti-slop:
// "No colored left-border cards"). Matched to the info note in
// docs/design/screens/admin-menu-y-precios.png ("El nuevo precio aplica a pedidos nuevos...").
const bannerVariants = cva('flex items-start gap-3 rounded-md px-4 py-3 text-sm', {
  variants: {
    variant: {
      info: 'bg-brand-50 text-brand-900',
      success: 'bg-success-50 text-brand-900',
      warning: 'bg-mustard-50 text-mustard-ink',
      danger: 'bg-wine-50 text-destructive',
    },
  },
  defaultVariants: {
    variant: 'info',
  },
});

const ICON: Record<NonNullable<VariantProps<typeof bannerVariants>['variant']>, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: OctagonAlert,
};

export interface AlertBannerProps extends VariantProps<typeof bannerVariants> {
  children: React.ReactNode;
  className?: string;
}

export function AlertBanner({ variant = 'info', children, className }: AlertBannerProps) {
  const resolved = variant ?? 'info';
  const Icon = ICON[resolved];
  return (
    <div role={resolved === 'danger' ? 'alert' : undefined} className={cn(bannerVariants({ variant }), className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
      <p className="leading-relaxed">{children}</p>
    </div>
  );
}

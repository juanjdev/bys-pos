import * as React from 'react';
import { cn } from '@/lib/utils';

interface CardSectionProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/** White card with a title row, 1px warm border, no shadow (DESIGN.md anti-slop). */
export function CardSection({ title, action, children, className }: CardSectionProps) {
  return (
    <section className={cn('rounded-xl border border-line bg-surface p-5', className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold tracking-title text-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

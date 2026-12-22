/**
 * Status semantics (DESIGN.md): ok = success, warning = mustard, danger = wine,
 * neutral = muted. Single source of truth for the dot color (StatusDotPill,
 * StatusChip's "subtle" tone) and the solid fill (StatusChip's "solid" tone,
 * used for the late kitchen timer past the 15 minute threshold).
 */
export type Status = 'ok' | 'warning' | 'danger' | 'neutral';

export const STATUS_COLOR: Record<Status, string> = {
  ok: 'bg-success-500',
  warning: 'bg-mustard-500',
  danger: 'bg-wine-700',
  neutral: 'bg-muted-foreground',
};

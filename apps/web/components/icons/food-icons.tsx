import * as React from 'react';

export interface FoodIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
}

/**
 * Custom food category icons, drawn at the same stroke style as lucide-react
 * (round caps/joins, no fill) but at stroke 1.75 since lucide has no close
 * match for these shapes. Matched to docs/design/screens/caja-nuevo-pedido.png.
 */
function createFoodIcon(path: React.ReactNode, displayName: string) {
  const Icon = React.forwardRef<SVGSVGElement, FoodIconProps>(({ size = 24, strokeWidth = 1.75, ...props }, ref) => (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {path}
    </svg>
  ));
  Icon.displayName = displayName;
  return Icon;
}

export const BurgerIcon = createFoodIcon(
  <>
    <path d="M4 8.7c0-2.9 3.6-5.2 8-5.2s8 2.3 8 5.2" />
    <path d="M3.5 9.9h17" />
    <path d="M3 14h18" />
    <path d="M3.5 17c0 1.4 3.8 2.5 8.5 2.5s8.5-1.1 8.5-2.5" />
    <path d="M3 17.1h18" />
  </>,
  'BurgerIcon',
);

export const HotDogIcon = createFoodIcon(
  <>
    <rect x="2.5" y="8" width="19" height="8" rx="4" />
    <path d="M4.3 12c1.1-1.4 2.2 1.4 3.4 0s2.2-1.4 3.4 0 2.2 1.4 3.4 0 2.2-1.4 3.4 0 2.2 1.4 3.4 0" />
  </>,
  'HotDogIcon',
);

export const EmpanadaIcon = createFoodIcon(
  <>
    <path d="M4 13.2c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    <path d="M4 13.2c.6.9 1.4.9 2 0s1.4-.9 2 0 1.4.9 2 0 1.4-.9 2 0 1.4.9 2 0 1.4-.9 2 0 1.4.9 2 0 1.4-.9 2 0" />
  </>,
  'EmpanadaIcon',
);

export const ArepaIcon = createFoodIcon(
  <>
    <path d="M3.5 15.8c0-4 3.8-7.1 8.5-7.1s8.5 3.1 8.5 7.1" />
    <path d="M3.5 15.8h17" />
    <path d="M7.2 11.6h9.6" />
  </>,
  'ArepaIcon',
);

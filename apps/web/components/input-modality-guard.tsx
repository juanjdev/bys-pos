'use client';

import * as React from 'react';

/**
 * Tracks whether the most recent interaction was a pointer (mouse/touch/pen)
 * or the keyboard, and reflects it as `data-input-modality` on <html>.
 *
 * `:focus-visible` is meant to solve this (and every interactive component
 * here already uses it, never plain `:focus`), but a browser's heuristic can
 * still mark a tap as "visible" in edge cases (e.g. focus returned to a
 * tile after closing a dialog it opened) -- review finding: a product tile
 * kept its focus ring after being tapped. This is the standard belt-and-
 * braces fix (the same approach the WICG focus-visible polyfill used before
 * the pseudo-class existed): globals.css forces every ring off while the
 * last interaction was a pointer, keyboard navigation still shows them.
 */
export function InputModalityGuard() {
  React.useEffect(() => {
    function onPointerDown() {
      document.documentElement.setAttribute('data-input-modality', 'pointer');
    }
    function onKeyDown() {
      document.documentElement.setAttribute('data-input-modality', 'keyboard');
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return null;
}

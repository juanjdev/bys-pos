import { describe, expect, it } from 'vitest';
import { initialAnimatedNumberState, nextAnimatedNumberState } from '@/components/pos/animated-number-state';

// animated-number.tsx (the component) is covered visually in /dev/ui and by the
// Playwright suite, not here -- see tests/categories.test.ts for why this
// project's Vitest config doesn't transform JSX. This tests the pure state
// transition the component is built on: the first render must never animate,
// and a change must.

describe('AnimatedNumber state', () => {
  it('starts at key 0, so the first render has no animation', () => {
    const state = initialAnimatedNumberState('$ 55.000');
    expect(state.key).toBe(0);
    expect(state.value).toBe('$ 55.000');
  });

  it('bumps the key when the value changes', () => {
    const initial = initialAnimatedNumberState('$ 55.000');
    const next = nextAnimatedNumberState(initial, '$ 60.000');
    expect(next.key).toBe(1);
    expect(next.value).toBe('$ 60.000');
  });

  it('does not bump the key when the value stays the same', () => {
    const initial = initialAnimatedNumberState('$ 55.000');
    const next = nextAnimatedNumberState(initial, '$ 55.000');
    expect(next).toEqual(initial);
  });

  it('keeps bumping on every later change, so each change replays the animation', () => {
    let state = initialAnimatedNumberState('$ 55.000');
    state = nextAnimatedNumberState(state, '$ 60.000');
    state = nextAnimatedNumberState(state, '$ 65.000');
    expect(state.key).toBe(2);
  });
});

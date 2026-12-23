/**
 * Pure state transition for AnimatedNumber, split out of the component (a .tsx
 * file) so it can be unit tested directly: this project's Vitest config only
 * transforms plain .ts modules, not JSX (see tests/categories.test.ts), so any
 * logic worth a fast unit test has to live outside the component file.
 *
 * `key` drives both whether the pop animation plays (it only plays when
 * `key > 0`) and the React `key` prop that remounts the span to replay the
 * CSS animation. It starts at 0 and only advances when the formatted value
 * actually changes, so the very first render never animates -- only a later
 * value change does.
 */
export interface AnimatedNumberState {
  value: string;
  key: number;
}

export function initialAnimatedNumberState(value: string): AnimatedNumberState {
  return { value, key: 0 };
}

export function nextAnimatedNumberState(state: AnimatedNumberState, value: string): AnimatedNumberState {
  if (state.value === value) return state;
  return { value, key: state.key + 1 };
}

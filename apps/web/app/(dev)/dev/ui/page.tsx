import { notFound } from 'next/navigation';
import { DevUiShowcase } from './dev-ui-showcase';

// Component showcase for building the design system (step 1). Never linked
// from the app, and 404s outside development so it never ships.
export default function DevUiPage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }

  return <DevUiShowcase />;
}

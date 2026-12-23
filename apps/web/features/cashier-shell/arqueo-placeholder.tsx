import { Banknote } from 'lucide-react';

/**
 * "Arqueo" (cash session / close) rail entry exists from step 2 so the nav is
 * complete, but the screen itself (docs/design/screens/caja-cierre-de-caja.png)
 * is step 3. Says plainly what's missing instead of a blank screen or a dead
 * link (PRODUCT.md "Say what is missing").
 */
export function ArqueoPlaceholder() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2">
        <Banknote className="h-7 w-7 text-muted-foreground" strokeWidth={1.75} />
      </span>
      <p className="text-lg font-bold tracking-title text-foreground">El arqueo llega pronto</p>
      <p className="max-w-sm text-base text-muted-foreground">
        El cierre de caja todavía se hace por fuera de esta pantalla. Esta sección se habilita en el próximo paso.
      </p>
    </div>
  );
}

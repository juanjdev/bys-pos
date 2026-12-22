'use client';

import * as React from 'react';
import { CupSoda } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { StatusChip } from '@/components/ui/status-chip';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AvatarInitials } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/data-table';
import { NumericKeypad } from '@/components/numeric-keypad';
import { CategoryChip } from '@/components/pos/category-chip';
import { StatusDotPill } from '@/components/pos/status-dot-pill';
import { ProductTile } from '@/components/pos/product-tile';
import { CartLine } from '@/components/pos/cart-line';
import { QtyStepper } from '@/components/pos/qty-stepper';
import { QuickCashButtons } from '@/components/pos/quick-cash-buttons';
import { KpiCard } from '@/components/pos/kpi-card';
import { CardSection } from '@/components/pos/card-section';
import { AnimatedNumber } from '@/components/pos/animated-number';
import { getCategoryIcon } from '@/components/icons';
import { BurgerIcon, EmpanadaIcon, HotDogIcon, ArepaIcon } from '@/components/icons/food-icons';
import { CATEGORY_KEYS, CATEGORY_STYLES, neutralCategoryStyle, type CategoryKey } from '@/lib/categories';
import { formatCop, formatCopSigned, formatDateCo, formatTimeCo } from '@/lib/format';

const NeutralCategoryIcon = getCategoryIcon('neutral');

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-b border-line-soft pb-10">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold tracking-title text-foreground">{title}</h2>
        {description ? <p className="text-base text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Swatch({ name, varName }: { name: string; varName: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="h-14 w-full rounded-md border border-line" style={{ backgroundColor: `var(${varName})` }} />
      <span className="text-xs font-semibold text-foreground">{name}</span>
      <span className="text-xs text-muted-foreground">{varName}</span>
    </div>
  );
}

const COLOR_TOKENS: Array<{ name: string; varName: string }> = [
  { name: 'brand-900', varName: '--color-brand-900' },
  { name: 'brand-600', varName: '--color-brand-600' },
  { name: 'brand-50', varName: '--color-brand-50' },
  { name: 'mustard-500', varName: '--color-mustard-500' },
  { name: 'mustard-50', varName: '--color-mustard-50' },
  { name: 'mustard-ink', varName: '--color-mustard-ink' },
  { name: 'wine-700', varName: '--color-wine-700' },
  { name: 'wine-50', varName: '--color-wine-50' },
  { name: 'ochre-600', varName: '--color-ochre-600' },
  { name: 'info-500', varName: '--color-info-500' },
  { name: 'success-500', varName: '--color-success-500' },
  { name: 'success-50', varName: '--color-success-50' },
  { name: 'ink', varName: '--color-ink' },
  { name: 'bg', varName: '--color-bg' },
  { name: 'surface', varName: '--color-surface' },
  { name: 'surface-2', varName: '--color-surface-2' },
  { name: 'line', varName: '--color-line' },
  { name: 'line-soft', varName: '--color-line-soft' },
  { name: 'on-dark-muted', varName: '--color-on-dark-muted' },
];

const BUTTON_VARIANTS = [
  { variant: 'default' as const, label: 'Primary' },
  { variant: 'outline' as const, label: 'Outline' },
  { variant: 'ghost' as const, label: 'Ghost' },
  { variant: 'danger-text' as const, label: 'Danger-text' },
  { variant: 'danger' as const, label: 'Danger' },
];

const BUTTON_SIZES = [
  { size: 'default' as const, label: '44px' },
  { size: 'lg' as const, label: '52px' },
  { size: 'xl' as const, label: '58px' },
];

export function DevUiShowcase() {
  const [serviceMode, setServiceMode] = React.useState('takeaway');
  const [period, setPeriod] = React.useState('today');
  const [category, setCategory] = React.useState<'all' | CategoryKey>('all');
  const [switchOn, setSwitchOn] = React.useState(true);
  const [amountDigits, setAmountDigits] = React.useState('');
  const [tableDigits, setTableDigits] = React.useState('');
  const [quickCash, setQuickCash] = React.useState<number | null>(50_000);
  const [burgerQty, setBurgerQty] = React.useState(2);
  const [cartQty, setCartQty] = React.useState(2);
  const [stepperMin, setStepperMin] = React.useState(0);
  const [stepperMax, setStepperMax] = React.useState(5);
  const [demoCounter, setDemoCounter] = React.useState(55_000);

  return (
    <main className="mx-auto flex max-w-[1320px] flex-col gap-10 bg-background px-8 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-title text-foreground">Sistema de diseño — Buenas y Santas POS</h1>
        <p className="text-base text-muted-foreground">
          Vista de desarrollo. No está enlazada desde la app y no existe en producción.
        </p>
      </header>

      <Section title="Color" description="Tokens de DESIGN.md expuestos como utilidades de Tailwind.">
        <div className="grid grid-cols-4 gap-4 sm:grid-cols-6">
          {COLOR_TOKENS.map((token) => (
            <Swatch key={token.varName} {...token} />
          ))}
        </div>
      </Section>

      <Section title="Tipografía" description="Plus Jakarta Sans vía next/font. Títulos con tracking -0.02em.">
        <div className="flex flex-col gap-2">
          <p className="text-2xs text-muted-foreground">11 — etiquetas del riel</p>
          <p className="text-xs text-muted-foreground">12 — texto auxiliar</p>
          <p className="text-sm text-muted-foreground">13 — texto auxiliar</p>
          <p className="text-base">14 — cuerpo</p>
          <p className="text-md font-semibold">15 — cuerpo y listas</p>
          <p className="text-lg font-semibold">17</p>
          <p className="text-xl font-bold tracking-title">20</p>
          <p className="text-2xl font-bold tracking-title">22</p>
          <p className="text-3xl font-bold tracking-title">24 — título de pantalla</p>
          <p className="text-4xl font-bold tracking-title">26</p>
          <p className="text-5xl font-extrabold tabular-nums tracking-title">29 — total</p>
          <p className="text-6xl font-extrabold tabular-nums tracking-title">39 — total de pago</p>
        </div>
      </Section>

      <Section title="Formato de dinero, hora y fecha" description="apps/web/lib/format.ts, zona horaria America/Bogota.">
        <div className="flex flex-wrap items-center gap-8">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">formatCop(55000)</span>
            <span className="text-2xl font-bold tabular-nums text-brand-600">{formatCop(55_000)}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">formatCopSigned(-2000)</span>
            <span className="text-2xl font-bold tabular-nums text-destructive">{formatCopSigned(-2_000)}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">formatTimeCo</span>
            <span className="text-2xl font-bold tabular-nums">{formatTimeCo(new Date('2026-12-22T16:42:00Z'))}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">formatDateCo</span>
            <span className="text-2xl font-bold">{formatDateCo(new Date('2026-12-22T16:42:00Z'))}</span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-xs text-muted-foreground">AnimatedNumber (clic para cambiar)</span>
            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold tabular-nums text-brand-600">
                <AnimatedNumber>{formatCop(demoCounter)}</AnimatedNumber>
              </span>
              <Button type="button" size="default" variant="outline" onClick={() => setDemoCounter((v) => v + 5_000)}>
                + $ 5.000
              </Button>
            </div>
          </div>
        </div>
      </Section>

      <Section
        title="Iconos de comida"
        description="Custom (burger, hot dog, empanada, arepa) + lucide-react (bebidas, genérico), stroke 1.75. Color del icono sobre el tinte, no el color de marca de la categoría (ver 'Categorías y contraste')."
      >
        <div className="flex flex-wrap gap-8">
          {([
            ['hamburguesas', BurgerIcon],
            ['perros', HotDogIcon],
            ['empanadas', EmpanadaIcon],
            ['arepas', ArepaIcon],
            ['bebidas', CupSoda],
          ] as const).map(([key, Icon]) => {
            const style = CATEGORY_STYLES[key];
            return (
              <div key={key} className="flex flex-col items-center gap-2">
                <span className="flex h-14 w-14 items-center justify-center rounded-lg" style={{ backgroundColor: style.tint }}>
                  <Icon size={28} style={{ color: style.iconColor }} strokeWidth={1.75} />
                </span>
                <span className="text-xs text-muted-foreground">{style.label}</span>
              </div>
            );
          })}
          {(() => {
            const neutral = neutralCategoryStyle('Categoría desconocida');
            return (
              <div className="flex flex-col items-center gap-2">
                <span className="flex h-14 w-14 items-center justify-center rounded-lg" style={{ backgroundColor: neutral.tint }}>
                  <NeutralCategoryIcon size={28} style={{ color: neutral.iconColor }} strokeWidth={1.75} />
                </span>
                <span className="text-xs text-muted-foreground">Desconocida (fallback)</span>
              </div>
            );
          })()}
        </div>
      </Section>

      <Section title="Button" description="primary, outline, ghost, danger-text, danger — tamaños 44 / 52 / 58 px (las teclas de PIN usan 64 px aparte).">
        <div className="flex flex-col gap-6">
          {BUTTON_VARIANTS.map(({ variant, label }) => (
            <div key={variant} className="flex flex-wrap items-center gap-4">
              <span className="w-28 text-sm font-semibold text-muted-foreground">{label}</span>
              {BUTTON_SIZES.map(({ size, label: sizeLabel }) => (
                <Button key={size} variant={variant} size={size}>
                  {label} {sizeLabel}
                </Button>
              ))}
            </div>
          ))}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
              <span className="w-28 text-sm font-semibold text-muted-foreground">Disabled</span>
              <Button disabled>Guardar cambios</Button>
            </div>
            <p className="pl-32 text-sm text-muted-foreground">
              Deshabilitado: completa el nombre y el precio del producto para guardar.
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="Segmented control"
        description="equal: caja-nuevo-pedido (Para llevar / Mesa), ancho completo, segmentos iguales. hug: admin-resumen-del-dia (Hoy / Semana / Mes), cada segmento según su etiqueta."
      >
        <div className="flex flex-col gap-4">
          <div className="max-w-sm">
            <SegmentedControl
              aria-label="Tipo de pedido"
              variant="equal"
              value={serviceMode}
              onChange={setServiceMode}
              options={[
                { value: 'takeaway', label: 'Para llevar' },
                { value: 'table', label: 'Mesa' },
              ]}
            />
          </div>
          <SegmentedControl
            aria-label="Periodo"
            variant="hug"
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'today', label: 'Hoy' },
              { value: 'week', label: 'Semana' },
              { value: 'month', label: 'Mes' },
            ]}
          />
          <div className="max-w-sm">
            <SegmentedControl
              aria-label="Tipo de pedido (deshabilitado)"
              variant="equal"
              value={serviceMode}
              onChange={setServiceMode}
              disabled
              options={[
                { value: 'takeaway', label: 'Para llevar' },
                { value: 'table', label: 'Mesa' },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title="Category chip" description="Fila de categorías de caja-nuevo-pedido, con punto de color. Solo categorías reales: una desconocida nunca aparece aquí (ver 'Iconos de comida').">
        <div className="flex flex-wrap gap-2">
          <CategoryChip label="Todo" selected={category === 'all'} onClick={() => setCategory('all')} />
          {CATEGORY_KEYS.map((key) => {
            const style = CATEGORY_STYLES[key];
            return (
              <CategoryChip
                key={key}
                label={style.label}
                color={style.color}
                selected={category === key}
                onClick={() => setCategory(key)}
              />
            );
          })}
        </div>
      </Section>

      <Section title="Status chip" description="ok, warning, danger, neutral — y la variante solid usada en el timer tardío de cocina.">
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip status="ok">Caja abierta</StatusChip>
          <StatusChip status="ok">Impresoras</StatusChip>
          <StatusChip status="warning">10-15 min</StatusChip>
          <StatusChip status="danger">Sin conexión</StatusChip>
          <StatusChip status="neutral">En pausa</StatusChip>
          <StatusChip status="danger" tone="solid">
            18 min
          </StatusChip>
        </div>
      </Section>

      <Section title="Status dot pill" description="Fila de 'Pagos registrados' en caja-cobrar.">
        <div className="flex flex-col gap-2">
          <StatusDotPill status="ok">Efectivo</StatusDotPill>
          <StatusDotPill status="neutral">Nequi</StatusDotPill>
          <StatusDotPill status="warning">Pendiente</StatusDotPill>
          <StatusDotPill status="danger">Rechazado</StatusDotPill>
        </div>
      </Section>

      <Section title="Product tile" description="Grid de productos de caja-nuevo-pedido, con badge de cantidad y estado agotado.">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <ProductTile
            name="Hamburguesa doble carne"
            priceCop={20_000}
            note="Papas opc."
            icon={getCategoryIcon('hamburguesas')}
            tint={CATEGORY_STYLES.hamburguesas.tint}
            iconColor={CATEGORY_STYLES.hamburguesas.iconColor}
            quantity={burgerQty}
            onClick={() => setBurgerQty((q) => q + 1)}
          />
          <ProductTile
            name="Perro especial"
            priceCop={12_000}
            note="Papas opc."
            icon={getCategoryIcon('perros')}
            tint={CATEGORY_STYLES.perros.tint}
            iconColor={CATEGORY_STYLES.perros.iconColor}
          />
          <ProductTile
            name="Empanada hawaiana"
            priceCop={3_500}
            note="Empanada"
            icon={getCategoryIcon('empanadas')}
            tint={CATEGORY_STYLES.empanadas.tint}
            iconColor={CATEGORY_STYLES.empanadas.iconColor}
          />
          <ProductTile
            name="Palitos de queso con bocadillo, porción grande para compartir"
            priceCop={6_000}
            icon={getCategoryIcon('arepas')}
            tint={CATEGORY_STYLES.arepas.tint}
            iconColor={CATEGORY_STYLES.arepas.iconColor}
            disabled
            disabledReason="Agotado: sin existencias hoy."
          />
          {(() => {
            const neutral = neutralCategoryStyle('Postres');
            return (
              <ProductTile
                name="Flan de la casa"
                priceCop={5_000}
                note="Categoría sin configurar"
                icon={getCategoryIcon('neutral')}
                tint={neutral.tint}
                iconColor={neutral.iconColor}
              />
            );
          })()}
        </div>
      </Section>

      <Section title="Cart line + Qty stepper" description="Panel del pedido en caja-nuevo-pedido.">
        <div className="flex max-w-md flex-col gap-4">
          <ul className="flex flex-col divide-y divide-line-soft">
            <CartLine
              name="Hamburguesa doble carne"
              modifiers="Con papas · Sin cebolla"
              quantity={cartQty}
              lineTotalCop={cartQty * 20_000 + cartQty * 4_000}
              onDecrease={() => setCartQty((q) => Math.max(0, q - 1))}
              onIncrease={() => setCartQty((q) => q + 1)}
            />
            <CartLine name="Gaseosa personal" modifiers="Coca-Cola" quantity={1} lineTotalCop={3_500} onDecrease={() => {}} onIncrease={() => {}} />
            <CartLine
              name="Empanada pollo con champiñones (worst case: a long product name that must wrap, never cut off)"
              modifiers="Con papas · Sin lechuga · Sin tomate · Sin cebolla · Sin salsas"
              quantity={1}
              lineTotalCop={8_000}
              onDecrease={() => {}}
              onIncrease={() => {}}
            />
          </ul>
          <div className="flex items-center gap-6">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">En el mínimo (0)</span>
              <QtyStepper quantity={stepperMin} min={0} onDecrease={() => setStepperMin((q) => Math.max(0, q - 1))} onIncrease={() => setStepperMin((q) => q + 1)} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">En el máximo (5)</span>
              <QtyStepper quantity={stepperMax} max={5} onDecrease={() => setStepperMax((q) => q - 1)} onIncrease={() => setStepperMax((q) => Math.min(5, q + 1))} />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Keypad" description="caja-cobrar / Abrir cajón: números, 000 y borrar. Sin ceros a la izquierda.">
        <div className="flex flex-wrap gap-10">
          <div className="flex max-w-xs flex-col gap-3">
            <span className="text-xs text-muted-foreground">Monto (con 000)</span>
            <p className="text-2xl font-bold tabular-nums">{amountDigits || '0'}</p>
            <NumericKeypad value={amountDigits} onChange={setAmountDigits} maxLength={9} />
          </div>
          <div className="flex max-w-xs flex-col gap-3">
            <span className="text-xs text-muted-foreground">Número de mesa (sin 000)</span>
            <p className="text-2xl font-bold tabular-nums">{tableDigits || '—'}</p>
            <NumericKeypad value={tableDigits} onChange={setTableDigits} maxLength={3} tripleZero={false} />
          </div>
        </div>
      </Section>

      <Section title="Quick cash buttons" description="caja-cobrar: Exacto / $40.000 / $50.000 / $100.000.">
        <div className="max-w-lg">
          <QuickCashButtons
            selectedAmountCop={quickCash}
            onSelect={setQuickCash}
            options={[{ amountCop: null, label: 'Exacto' }, { amountCop: 40_000 }, { amountCop: 50_000 }, { amountCop: 100_000 }]}
          />
        </div>
      </Section>

      <Section title="KPI card" description="admin-resumen-del-dia.">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <KpiCard label="Ventas de hoy" value={formatCop(1_245_000)} delta="+12% vs. ayer" deltaTone="positive" />
          <KpiCard label="Pedidos" value="38" delta="-4% vs. ayer" deltaTone="negative" />
          <KpiCard label="Ticket promedio" value={formatCop(32_760)} deltaTone="neutral" />
          <KpiCard label="Diferencia de caja" value={formatCopSigned(-2_000)} delta="Faltan" deltaTone="negative" />
        </div>
      </Section>

      <Section title="Card section" description="Contenedor con título, usado en resúmenes y formularios.">
        <CardSection title="Movimientos de caja" action={<Button size="default" variant="ghost">Ver todo</Button>}>
          <p className="text-base text-muted-foreground">No hay movimientos registrados hoy.</p>
        </CardSection>
      </Section>

      <Section title="Data table" description="admin-menu-y-precios, con fila seleccionada y toggle de disponibilidad.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Producto</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Precio</TableHead>
              <TableHead>Disponible</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow selected>
              <TableCell className="font-semibold">Hamburguesa doble carne</TableCell>
              <TableCell>Hamburguesas</TableCell>
              <TableCell className="tabular-nums">{formatCop(20_000)}</TableCell>
              <TableCell>
                <Switch checked={switchOn} onCheckedChange={setSwitchOn} aria-label="Disponible" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold">Palitos de queso con bocadillo</TableCell>
              <TableCell>Arepas y más</TableCell>
              <TableCell className="tabular-nums">{formatCop(6_000)}</TableCell>
              <TableCell>
                <Switch checked={false} aria-label="Disponible" disabled />
              </TableCell>
            </TableRow>
            <TableRow className="animate-pulse">
              <TableCell colSpan={4} className="text-muted-foreground">
                Cargando productos…
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Section>

      <Section title="Toggle switch" description="brand-600 cuando está activo.">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2">
            <Switch checked={switchOn} onCheckedChange={setSwitchOn} aria-label="Disponible" />
            <span className="text-sm text-muted-foreground">{switchOn ? 'Activado' : 'Desactivado'}</span>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked disabled aria-label="Disponible (deshabilitado)" />
            <span className="text-sm text-muted-foreground">Deshabilitado</span>
          </div>
        </div>
      </Section>

      <Section title="Modal dialog" description="Abrir cajón: centrado, con sombra (la única superficie con sombra además del segmento seleccionado).">
        <div className="flex flex-col gap-6">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Abrir modal de ejemplo</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Abrir cajón</DialogTitle>
                <DialogDescription>Queda registrado quién lo abre, cuándo y por qué.</DialogDescription>
              </DialogHeader>
              <div className="py-4">
                <Label htmlFor="dev-ui-note">Nota (opcional)</Label>
                <Input id="dev-ui-note" placeholder="Pan" className="mt-2" />
              </div>
              <DialogFooter>
                <Button variant="ghost">Cancelar</Button>
                <Button>Abrir cajón y registrar salida</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-muted-foreground">Vista previa del estado abierto</span>
            {/* Plain markup, not the Dialog subcomponents: DialogTitle/DialogDescription
                read Radix's Dialog context and throw outside an actual <Dialog>. */}
            <div className="relative max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-modal">
              <div className="flex flex-col gap-1.5 pr-10">
                <h3 className="text-3xl font-bold tracking-title text-foreground">Abrir cajón</h3>
                <p className="text-base text-muted-foreground">Queda registrado quién lo abre, cuándo y por qué.</p>
              </div>
              <div className="mt-6 flex items-center justify-end gap-3 border-t border-line-soft pt-5">
                <Button variant="ghost">Cancelar</Button>
                <Button>Abrir cajón y registrar salida</Button>
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Alert banner" description="Fondo con tinte completo, sin borde de color a la izquierda.">
        <div className="flex flex-col gap-3">
          <AlertBanner variant="info">El nuevo precio aplica a pedidos nuevos. Los pedidos y cierres anteriores no cambian.</AlertBanner>
          <AlertBanner variant="success">Caja cuadrada: la diferencia es $ 0.</AlertBanner>
          <AlertBanner variant="warning">Hay una caja abierta de ayer sin cerrar.</AlertBanner>
          <AlertBanner variant="danger">Sin conexión con la impresora de cocina.</AlertBanner>
        </div>
      </Section>

      <Section title="Avatar initials" description="caja-ingreso-con-pin: un color por persona.">
        <div className="flex items-center gap-4">
          <AvatarInitials name="Marta Arenas" color="var(--color-mustard-500)" size="lg" />
          <AvatarInitials name="Luis Uribe" color="var(--color-info-50)" textColor="var(--color-info-500)" size="md" />
          <AvatarInitials name="Administrador" color="var(--color-wine-50)" textColor="var(--color-wine-700)" size="sm" />
        </div>
      </Section>

      <Section title="Input + Label" description="Campos de formulario compartidos.">
        <div className="flex max-w-sm flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-ui-name">Nombre</Label>
            <Input id="dev-ui-name" placeholder="Hamburguesa doble carne" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-ui-disabled">Precio (deshabilitado)</Label>
            <Input id="dev-ui-disabled" defaultValue="$ 20.000" disabled />
          </div>
        </div>
      </Section>
    </main>
  );
}

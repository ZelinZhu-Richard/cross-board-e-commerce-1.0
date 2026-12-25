'use client';
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import type { VariantView } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { T } from '@/components/ui/misc';
import { useBuy } from './buy-context';
import { choicesOf, pick, sameColor } from './buying';

const chip = 'flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-line-strong bg-white px-3 text-sm transition-colors hover:border-navy has-checked:border-navy has-checked:bg-navy-tint has-checked:font-semibold has-checked:shadow-[inset_0_0_0_1px_var(--color-navy)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-navy';

/** Radio buttons underneath, so arrow keys work and the choice is read out. */
export function VariantPicker() {
  const t = useTranslations('product.buy');
  const { product: p, variant, setVariant } = useBuy();
  const name = useId();
  if (!variant || p.variants.length < 2 && !variant.options.color && !variant.options.size) return null;
  const { listed, colors, sizes } = choicesOf(p.variants);
  const gone = (v: VariantView | undefined) => p.readyToShip && !!v && v.stock <= 0;
  const soldOut = <span className="sr-only">{t('soldOut')}</span>;
  if (listed) {
    return (
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t('option')}</legend>
        <div className="flex flex-wrap gap-2">
          {p.variants.map((v) => (
            <label key={v.id} className={cn(chip, gone(v) && 'text-steel line-through')}>
              <input type="radio" name={name} className="sr-only" checked={v.id === variant.id} onChange={() => setVariant(v)} />
              {v.options.color && <T text={v.options.color} />}{v.options.size} <span className="data">{v.sku}</span>{gone(v) && soldOut}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {colors.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('color')}</legend>
          <div className="flex flex-wrap gap-2">
            {colors.map(({ key, color }) => {
              const none = p.readyToShip && p.variants.filter((v) => sameColor(v, key)).every((v) => v.stock <= 0);
              return (
                <label key={key} className={cn(chip, none && 'text-steel line-through')}>
                  <input type="radio" name={`${name}-color`} className="sr-only" checked={sameColor(variant, key)} onChange={() => setVariant(pick(p.variants, variant, { color: key }))} />
                  {color.hex && <span aria-hidden className="size-5 rounded-full border border-line-strong" style={{ background: color.hex }} />}
                  <T text={color} fallback={color.hex} />{none && soldOut}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {sizes.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('size')}</legend>
          <div className="flex flex-wrap gap-2">
            {sizes.map((size) => {
              const here = p.variants.find((v) => v.options.size === size && (!variant.options.color || JSON.stringify(v.options.color) === JSON.stringify(variant.options.color)));
              return (
                <label key={size} className={cn(chip, 'data', !here && 'border-dashed text-steel', gone(here) && 'text-steel line-through')}>
                  <input type="radio" name={`${name}-size`} className="sr-only" checked={variant.options.size === size} onChange={() => setVariant(pick(p.variants, variant, { size }))} />
                  {size}{gone(here) && soldOut}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}

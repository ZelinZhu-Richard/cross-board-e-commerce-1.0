'use client';
import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale } from '@zelo/shared';
import { readerFirst } from '@/lib/locales';
import { toCount } from '@/lib/parse';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Section, Trouble } from './form-parts';
import { codesOf, fillGrid, MAX_VARIANTS, rowKey, sizesOf, variantName, type ColorRow, type VariantRow } from './product-form';
import type { SectionProps } from './product-editor';

/** Colors factories name every day. The shade is a starting point and can be changed. */
const COMMON: Omit<ColorRow, 'key'>[] = [
  { en: 'Black', zh: '黑色', hex: '#1A1A1A' }, { en: 'White', zh: '白色', hex: '#FFFFFF' }, { en: 'Natural', zh: '本白', hex: '#EFE6D5' }, { en: 'Navy', zh: '藏青', hex: '#1B2A4A' }, { en: 'Gray', zh: '灰色', hex: '#8A8D91' }, { en: 'Khaki', zh: '卡其', hex: '#B79F78' },
  { en: 'Brown', zh: '棕色', hex: '#6B4430' }, { en: 'Army green', zh: '军绿', hex: '#4B5638' }, { en: 'Red', zh: '红色', hex: '#B3261E' }, { en: 'Pink', zh: '粉色', hex: '#EBB8C0' }, { en: 'Sky blue', zh: '天蓝', hex: '#8FBBDD' },
];
const SIZE_SETS: Record<string, string[]> = { bags: ['S, M, L'], hats: ['S/M, L/XL', '56cm, 58cm, 60cm'], shirts: ['S, M, L, XL', 'S, M, L, XL, XXL, 3XL'], shoes: ['35, 36, 37, 38, 39, 40', '39, 40, 41, 42, 43, 44, 45'] };
const cell = 'h-10 px-2 text-sm';

export function VariantEditor({ form: f, problems, edit, department, news }: SectionProps & { department: string | null; news: string | null }) {
  const t = useTranslations('selling.options');
  const names = useTranslations('common');
  const err = useTranslations('selling.errors');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const [all, setAll] = useState('');
  const codes = codesOf(f);
  const grid = fillGrid(f);
  const tooMany = grid.variants.length > MAX_VARIANTS;
  const plain = f.variants.length === 1 && !f.colors.length && !f.variants[0]!.size.trim();
  const total = f.variants.reduce((n, v) => n + (toCount(v.stock) ?? 0), 0);
  const nameOf = (v: VariantRow) => variantName(v, f.colors, locale) || t('single');
  const colorName = (c: ColorRow, n: number) => (locale === 'zh' ? c.zh || c.en : c.en || c.zh) || `${t('color')} ${n + 1}`;
  const setColor = (key: string, patch: Partial<ColorRow>) => edit((x) => ({ colors: x.colors.map((c) => (c.key === key ? { ...c, ...patch } : c)) }), 'colors');
  // The list of sizes follows the lines, unless something typed there has not been turned into lines yet.
  const put = (key: string, patch: Partial<VariantRow>, ...fields: string[]) => edit((x) => { const variants = x.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)); return { variants, ...(patch.size !== undefined ? { sizes: sizesOf(variants).join(', ') } : {}) }; }, ...fields);
  const removeRows = (keep: (v: VariantRow) => boolean, colors = f.colors) => edit((x) => {
    const left = x.variants.filter(keep);
    const variants = left.length ? left : [{ key: rowKey(), colorKey: null, size: '', sku: '', delta: '', stock: '0' }];
    return { variants, colors, sizes: sizesOf(variants).join(', ') };
  }, 'variants', 'colors', 'sizes');
  const addColor = (c: Omit<ColorRow, 'key'>) => edit((x) => ({ colors: [...x.colors, { key: rowKey(), ...c }] }), 'colors');
  const unused = COMMON.filter((c) => !f.colors.some((x) => x.en.toLowerCase() === c.en.toLowerCase() || x.zh === c.zh));
  const stockAll = toCount(all);

  return (
    <Section id="options" title={t('title')} body={t('body')}>
      {news && <p role="status" className="mb-5 rounded-md bg-navy-tint px-4 py-3 text-sm">{news}</p>}
      <div className="grid gap-x-10 gap-y-7 rounded-lg bg-mist p-4 md:p-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <h3 className="mb-2 text-sm">{t('colors')}</h3>
          {f.colors.length ? (
            <ul className="flex flex-col gap-2">
              {f.colors.map((c, i) => (
                <li key={c.key}>
                  <div className="flex items-center gap-2">
                    <input type="color" aria-label={t('swatch', { n: i + 1 })} value={c.hex || '#cccccc'} onChange={(e) => setColor(c.key, { hex: e.target.value.toUpperCase() })} className="h-10 w-11 shrink-0 cursor-pointer rounded-md border border-line-strong bg-white p-1" />
                    {readerFirst(locale).map((l) => <Input key={l} lang={LOCALE_META[l].bcp47} aria-label={t('colorIn', { n: i + 1, language: names(`languageNames.${l}`) })} aria-invalid={problems[`colors.${i}`] && (l === 'en' || problems[`colors.${i}`] === 'colorName') ? true : undefined} placeholder={names(`languageNames.${l}`)} maxLength={40} value={c[l]} onChange={(e) => setColor(c.key, { [l]: e.target.value })} className={cell} />)}
                    <IconButton label={t('removeColor', { name: colorName(c, i), count: f.variants.filter((v) => v.colorKey === c.key).length })} className="size-10" onClick={() => removeRows((v) => v.colorKey !== c.key, f.colors.filter((x) => x.key !== c.key))}><X className="size-4.5" /></IconButton>
                  </div>
                  {problems[`colors.${i}`] && <Trouble>{err(problems[`colors.${i}`]!)}</Trouble>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-steel">{t('colorsNone')}</p>}
          <p className="mt-3 mb-1.5 text-xs text-steel">{t('quick')}</p>
          <div className="flex flex-wrap gap-1.5">
            {unused.map((c) => <button key={c.en} onClick={() => addColor(c)} className="inline-flex h-10 items-center gap-1.5 rounded-md border bg-white px-2.5 text-sm hover:border-navy"><span aria-hidden className="size-4 rounded-full border border-line-strong" style={{ background: c.hex }} />{c[locale]}</button>)}
            <button onClick={() => addColor({ en: '', zh: '', hex: '#CCCCCC' })} className="inline-flex h-10 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-navy hover:bg-navy-tint"><Plus className="size-4" aria-hidden />{t('addColor')}</button>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <Field label={<h3 className="text-sm">{t('sizes')}</h3>} hint={t('sizesHint')} error={problems.sizes ? err(problems.sizes) : null}><Input value={f.sizes} maxLength={300} placeholder={t('sizesExample')} onChange={(e) => edit({ sizes: e.target.value }, 'sizes')} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (grid.added && !tooMany) edit(() => ({ variants: grid.variants }), 'variants', 'colors', 'sizes'); } }} /></Field>
          {department && SIZE_SETS[department] && <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-steel">{t('quickSizes')}</span>{SIZE_SETS[department].map((s) => { const x = s.split(', '); return <button key={s} onClick={() => edit({ sizes: s }, 'sizes')} className="data h-10 rounded-md border bg-white px-2.5 text-sm hover:border-navy">{x.length > 3 ? `${x[0]} – ${x.at(-1)}` : s}</button>; })}</div>}
          <Button className="mt-1 self-start whitespace-normal" disabled={!grid.added || tooMany} onClick={() => edit(() => ({ variants: grid.variants }), 'variants', 'colors', 'sizes')}>{t('make', { count: grid.added })}</Button>
          {tooMany && <Trouble>{t('tooMany', { total: grid.variants.length, max: MAX_VARIANTS })}</Trouble>}
        </div>
      </div>

      {problems.variants && <div className="mt-4"><Trouble>{err(problems.variants)}</Trouble></div>}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <p className="data text-sm font-medium" aria-live="polite">{t('total', { count: total, rows: f.variants.length })}</p>
        {f.variants.length > 1 && (
          <div className="flex items-end gap-2">
            <Field label={t('setAll')}><Input inputMode="numeric" value={all} className="data h-10 w-32" onChange={(e) => setAll(e.target.value)} /></Field>
            <Button size="sm" variant="secondary" className="h-10" disabled={stockAll === null} onClick={() => { edit((x) => ({ variants: x.variants.map((v) => ({ ...v, stock: String(stockAll) })) }), 'variants'); setAll(''); }}>{t('apply')}</Button>
          </div>
        )}
      </div>
      {/* One set of inputs: a table where there is room, blocks of two columns on a phone. */}
      <div role="table" aria-label={t('title')} className="mt-3 text-sm">
        <div role="row" className="hidden border-b pb-2 text-steel md:grid md:grid-cols-(--cols) md:gap-2" style={{ '--cols': COLS } as never}>
          {[t('color'), t('size'), t('code'), t('delta'), t('stock')].map((h) => <span role="columnheader" key={h}>{h}</span>)}<span role="columnheader" className="sr-only">{t('variant')}</span>
        </div>
        {f.variants.map((v, i) => {
          const say = (field: string) => ({ 'aria-label': t('of', { field, name: nameOf(v) }) });
          const wrong = (k: string) => problems[`variants.${i}.${k}`];
          const note = (k: string) => wrong(k) && <Trouble>{err(wrong(k)!)}</Trouble>;
          const color = f.colors.find((c) => c.key === v.colorKey);
          return (
            <div role="row" key={v.key} className="grid grid-cols-2 gap-x-3 gap-y-2 border-b py-3 md:grid-cols-(--cols) md:gap-2 md:py-1.5" style={{ '--cols': COLS } as never}>
              <div role="cell" className="col-span-2 flex items-center gap-2 md:col-span-1">
                <span aria-hidden className="size-5 shrink-0 rounded-full border border-line-strong" style={{ background: color?.hex || 'white' }} />
                {f.colors.length ? <div className="min-w-0 flex-1"><Select className="h-10 pl-2 text-sm" {...say(t('color'))} value={f.colors.findIndex((x) => x.key === v.colorKey)} onChange={(e) => put(v.key, { colorKey: f.colors[Number(e.target.value)]?.key ?? null }, 'variants', 'colors')}><option value={-1}>{t('noColor')}</option>{f.colors.map((c, n) => <option key={c.key} value={n}>{colorName(c, n)}</option>)}</Select></div> : <span className="truncate text-steel">{plain ? t('single') : t('noColor')}</span>}
                <span className="md:hidden"><Remove name={nameOf(v)} disabled={f.variants.length === 1} onClick={() => removeRows((x) => x.key !== v.key)} /></span>
              </div>
              <div role="cell"><Caption>{t('size')}</Caption><Input className={cell} maxLength={20} {...say(t('size'))} aria-invalid={wrong('size') ? true : undefined} value={v.size} onChange={(e) => put(v.key, { size: e.target.value }, 'variants', 'sizes')} />{note('size')}</div>
              <div role="cell"><Caption>{t('code')}</Caption><Input className={`data ${cell}`} maxLength={60} {...say(t('code'))} aria-invalid={wrong('sku') ? true : undefined} value={v.sku} placeholder={codes[i]} onChange={(e) => put(v.key, { sku: e.target.value }, `variants.${i}.sku`)} />{note('sku')}</div>
              <div role="cell"><Caption>{t('delta')}</Caption><Input className={`data ${cell}`} inputMode="text" {...say(t('delta'))} aria-invalid={wrong('priceDelta') ? true : undefined} value={v.delta} placeholder="0" onChange={(e) => put(v.key, { delta: e.target.value }, `variants.${i}.priceDelta`)} />{note('priceDelta')}</div>
              <div role="cell"><Caption>{t('stock')}</Caption><Input className={`data ${cell}`} inputMode="numeric" {...say(t('stock'))} aria-invalid={wrong('stock') ? true : undefined} value={v.stock} onFocus={(e) => e.target.select()} onChange={(e) => put(v.key, { stock: e.target.value }, `variants.${i}.stock`)} title={format.number(toCount(v.stock) ?? 0)} />{note('stock')}</div>
              <div role="cell" className="hidden md:block"><Remove name={nameOf(v)} disabled={f.variants.length === 1} onClick={() => removeRows((x) => x.key !== v.key)} /></div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <Button size="sm" variant="quiet" className="h-10" disabled={f.variants.length >= MAX_VARIANTS} icon={<Plus className="size-4" aria-hidden />} onClick={() => edit((x) => ({ variants: [...x.variants, { key: rowKey(), colorKey: x.colors[0]?.key ?? null, size: '', sku: '', delta: '', stock: '0' }] }), 'variants')}>{t('addRow')}</Button>
        <p className="max-w-prose text-xs text-steel">{t('codeHint')} {t('deltaHint')}</p>
      </div>
    </Section>
  );
}
const COLS = 'minmax(0,1.3fr) minmax(0,0.8fr) minmax(0,1.3fr) minmax(0,0.9fr) minmax(0,0.9fr) 2.5rem';
const Caption = ({ children }: { children: string }) => <span aria-hidden className="mb-1 block text-xs text-steel md:hidden">{children}</span>;
function Remove({ name, disabled, onClick }: { name: string; disabled: boolean; onClick: () => void }) {
  const t = useTranslations('selling.options');
  return <IconButton label={t('removeRow', { name })} className="size-10" disabled={disabled} onClick={onClick}><Trash2 className="size-4.5" /></IconButton>;
}

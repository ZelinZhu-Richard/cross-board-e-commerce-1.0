'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type CategoryNode, type LocalizedText } from '@zelo/shared';
import { readerFirst } from '@/lib/locales';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Badge, T } from '@/components/ui/misc';
import { useText } from './use-text';
import { LanguagePair, Section, Trouble } from './form-parts';
import { MAX_SPECS, MAX_TAGS, rowKey, sameSpec, type SpecLine } from './product-form';
import type { SectionProps } from './product-editor';
import { TagInput } from './tag-input';

export function WordEditor({ form: f, problems, edit, categories, children }: SectionProps & { categories: CategoryNode[]; children: React.ReactNode }) {
  const t = useTranslations('selling.words');
  const err = useTranslations('selling.errors');
  const c = useTranslations('common');
  const text = useText();
  const bad = (k: string) => (problems[k] ? err(problems[k]) : null);
  return (
    <Section id="words" title={t('title')} body={t('body')}>
      {children}
      <div className="flex flex-col gap-6">
        <LanguagePair label={t('titleField')} hint={t('titleHint')} maxLength={200} value={f.title} error={bad('title')} onChange={(l, v) => edit((x) => ({ title: { ...x.title, [l]: v } }), 'title', 'description')} />
        <LanguagePair label={t('description')} rows={7} maxLength={5000} value={f.description} error={bad('description')} onChange={(l, v) => edit((x) => ({ description: { ...x.description, [l]: v } }), 'description')}
          extra={(l) => f.aiTranslated.includes(l) && <div className="flex flex-wrap items-center gap-x-3"><Badge>{t('ai')}</Badge><button className="min-h-10 text-xs font-medium text-navy underline-offset-4 hover:underline" onClick={() => edit((x) => ({ aiTranslated: x.aiTranslated.filter((y) => y !== l) }))}>{t('notAi')}</button><p className="basis-full text-xs text-steel">{t('aiHint')}</p></div>} />
        <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
          <Field label={t('category')} error={bad('categoryId')}>
            <Select value={f.categoryId} onChange={(e) => edit({ categoryId: e.target.value }, 'categoryId')}>
              <option value="" disabled>{t('chooseCategory')}</option>
              {categories.map((top) => <optgroup key={top.id} label={text(top.names)}>{top.children.map((x) => <option key={x.id} value={x.id}>{text(x.names)}</option>)}<option value={top.id}>{t('allOf', { name: text(top.names) })}</option></optgroup>)}
            </Select>
          </Field>
          <Field label={t('sku')} hint={t('skuHint')} error={bad('sku')}><Input className="data" maxLength={60} value={f.sku} onChange={(e) => edit({ sku: e.target.value }, 'sku')} /></Field>
        </div>
        <TagInput label={t('tags')} optional={c('optional')} hint={t('tagsHint')} add={t('tagAdd')} removeLabel={(name) => t('tagRemove', { name })} values={f.tags} max={MAX_TAGS} maxLength={40} onChange={(tags) => edit({ tags })} />
      </div>
    </Section>
  );
}

/** Facts buyers compare. Both languages come ready, so only the values are typed. */
const COMMON: { key: string; label: LocalizedText }[] = [
  { key: 'material', label: { en: 'Material', zh: '材质' } }, { key: 'dimensions', label: { en: 'Dimensions', zh: '尺寸' } }, { key: 'lining', label: { en: 'Lining', zh: '里料' } }, { key: 'closure', label: { en: 'Closure', zh: '开合方式' } },
  { key: 'logo', label: { en: 'Logo methods', zh: '标志工艺' } }, { key: 'packing', label: { en: 'Packing', zh: '包装' } }, { key: 'care', label: { en: 'Care', zh: '洗护' } },
];

export function SpecEditor({ form: f, problems, edit }: SectionProps) {
  const t = useTranslations('selling.specs');
  const names = useTranslations('common');
  const order = readerFirst(useLocale());
  const err = useTranslations('selling.errors');
  const put = (key: string, part: 'label' | 'value', l: 'en' | 'zh', v: string) => edit((x) => ({ specs: x.specs.map((s) => (s.key === key ? { ...s, [part]: { ...s[part], [l]: v } } : s)) }), 'specs');
  const add = (name: string, label: LocalizedText) => edit((x) => ({ specs: [...x.specs, { key: rowKey(), name, label: { en: label.en ?? '', zh: label.zh ?? '' }, value: { en: '', zh: '' } }] }), 'specs');
  const unused = COMMON.filter((x) => !f.specs.some((s) => sameSpec(s, { ...x, value: {} })));
  const cell = (s: SpecLine, i: number, part: 'label' | 'value', l: 'en' | 'zh') => {
    const problem = problems[`specs.${i}.${part}`];
    return <Input lang={LOCALE_META[l].bcp47} className="h-10 px-2.5 text-sm" maxLength={part === 'label' ? 60 : 300} aria-label={t(part === 'label' ? 'nameIn' : 'valueIn', { n: i + 1, language: names(`languageNames.${l}`) })} placeholder={t(part === 'label' ? 'name' : 'value')} aria-invalid={problem && !s[part][l].trim() ? true : undefined} value={s[part][l]} onChange={(e) => put(s.key, part, l, e.target.value)} />;
  };
  return (
    <Section id="specs" title={t('title')} body={t('body')}>
      {f.specs.length > 0 && (
        <>
          <div aria-hidden className="mb-1 hidden grid-cols-[1fr_1fr_2.5rem] gap-x-4 text-sm text-steel md:grid">{order.map((l) => <span key={l}>{names(`languageNames.${l}`)}</span>)}</div>
          <ul className="border-t">
            {f.specs.map((s, i) => (
              <li key={s.key} className="grid grid-cols-[1fr_2.5rem] gap-x-4 gap-y-2 border-b py-3 md:grid-cols-[1fr_1fr_2.5rem] md:py-2">
                {order.map((l) => <div key={l} className="col-start-1 grid grid-cols-[2fr_3fr] gap-2 md:col-start-auto">{cell(s, i, 'label', l)}{cell(s, i, 'value', l)}</div>)}
                <IconButton label={t('remove', { n: i + 1 })} className="col-start-2 row-start-1 size-10 md:col-start-3" onClick={() => edit((x) => ({ specs: x.specs.filter((y) => y.key !== s.key) }), 'specs')}><Trash2 className="size-4.5" /></IconButton>
                {(['label', 'value'] as const).map((part) => problems[`specs.${i}.${part}`] && <div key={part} className="col-span-full"><Trouble>{err(problems[`specs.${i}.${part}`]!)}</Trouble></div>)}
              </li>
            ))}
          </ul>
        </>
      )}
      {f.specs.length < MAX_SPECS && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="quiet" className="h-10" icon={<Plus className="size-4" aria-hidden />} onClick={() => add('', {})}>{t('add')}</Button>
          {unused.length > 0 && <span className="text-xs text-steel">{t('quick')}</span>}
          {unused.map((x) => <button key={x.key} onClick={() => add(x.key, x.label)} className="h-10 rounded-md border bg-white px-2.5 text-sm hover:border-navy"><T text={x.label} /></button>)}
        </div>
      )}
    </Section>
  );
}

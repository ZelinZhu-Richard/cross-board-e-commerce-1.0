'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { placeText, CAPABILITIES, type FileView, type Locale, type ManagedStorefront } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/cn';
import { Button, IconButton } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { Badge, PageHeading, Verified } from '@/components/ui/misc';
import { Dialog } from '@/components/ui/overlay';
import { formatTime } from '@/components/ui/time';
import { useRowFocus } from '@/components/ui/use-row-focus';
import { readableAccent } from '@/components/storefront/accent';
import { StoreMark } from '@/components/storefront/store-mark';
import { useMe } from '@/components/shell/preferences';
import { FeaturedPicker, type Featured } from './featured-picker';
import { LanguagePair, Section, Trouble } from './form-parts';
import { LeaveGuard } from './leave-guard';
import { checkOf, fromShop, MAX_FEATURED, MAX_GALLERY, renamed, shopChanged, shopFromServer, shopProblems, toShop, type ShopForm, type ShopProblems } from './storefront-form';
import { SaveBar, type Said } from './save-bar';
import { Chips, TagInput } from './tag-input';
import { DropArea, PickButton, UploadStatus } from './upload-parts';
import { useDraft } from './use-draft';
import { useText } from './use-text';
import { useUploads } from './use-uploads';
import { Verification } from './verification';

const COUNTRIES = ['CN', 'US', 'GB', 'CA', 'AU', 'DE', 'FR', 'IT', 'ES', 'NL', 'JP', 'KR', 'SG', 'TW', 'HK', 'VN', 'IN', 'MX', 'BR', 'AE'];
const SECTIONS = [['top', 'top'], ['company', 'company'], ['facts', 'facts'], ['abilities', 'abilities'], ['policies', 'policies'], ['gallery', 'gallery'], ['featured', 'featured']] as const;

export function StorefrontEditor({ initial, featured }: { initial: ManagedStorefront; featured: Featured[] }) {
  const t = useTranslations('selling.shop');
  const v = useTranslations('selling.verify');
  const e = useTranslations('selling.editor');
  const conflict = useTranslations('selling.conflict');
  const photo = useTranslations('selling.photos');
  const err = useTranslations('selling.errors');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const text = useText();
  const toast = useToast();
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const isDemo = me?.isDemo ?? false;
  const canEdit = me?.org?.role === 'OWNER' || me?.org?.role === 'MANAGER';
  const root = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(() => fromShop(initial));
  const [problems, setProblems] = useState<ShopProblems>({});
  const [busy, setBusy] = useState(false);
  const [focusFirst, setFocusFirst] = useState(0);
  const [question, setQuestion] = useState<{ kind: 'changed' | 'rename'; answer: (a: 'mine' | 'theirs' | 'stop') => void } | null>(null);
  const [skipped, setSkipped] = useState(0);
  useRowFocus();

  /** Change part of the form. The changed fields, or the ones named, lose their complaint. */
  const edit = useCallback((change: Partial<ShopForm> | ((f: ShopForm) => Partial<ShopForm>), ...fields: string[]) => {
    const touched = typeof change === 'function' ? fields : Object.keys(change);
    setForm((f) => ({ ...f, ...(typeof change === 'function' ? change(f) : change) }));
    setProblems((p) => { const left = Object.fromEntries(Object.entries(p).filter(([k]) => !touched.some((x) => k === x || k.startsWith(`${x}.`)))); return Object.keys(left).length === Object.keys(p).length ? p : left; });
  }, []);
  const banner = useUploads('STOREFRONT', (f: FileView) => edit({ bannerUrl: f.url }));
  const logo = useUploads('STOREFRONT', (f: FileView) => edit({ logoUrl: f.url }));
  const gallery = useUploads('STOREFRONT', (f: FileView) => edit((x) => ({ galleryUrls: [...x.galleryUrls, f.url] })));
  const uploading = banner.active || logo.active || gallery.active;
  const dirty = canEdit && (JSON.stringify(form) !== JSON.stringify(fromShop(saved)) || uploading);
  const [said, setSaid] = useState<Said>(null);
  useEffect(() => { if (dirty && !Object.keys(problems).length) setSaid(null); }, [dirty, form, problems]);
  const draft = useDraft(`shop:${me?.org?.id}`, { form, saved }, dirty && !busy);
  const nameChanged = renamed(saved, form);
  const room = MAX_GALLERY - form.galleryUrls.length - gallery.items.filter((u) => u.state !== 'failed').length;
  const bad = (k: string) => (problems[k] ? err(problems[k]) : null);
  const country = (x: string) => (c.has(`countries.${x}`) ? c(`countries.${x}`) : x);

  useEffect(() => { if (!focusFirst) return; const first = root.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]'); first?.focus({ preventScroll: true }); first?.scrollIntoView({ block: 'center' }); }, [focusFirst]);
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, []);
  const complain = (p: ShopProblems) => { setProblems(p); setFocusFirst((n) => n + 1); setSaid({ tone: 'alert', text: e('fix') }); };
  const ask = (kind: 'changed' | 'rename') => new Promise<'mine' | 'theirs' | 'stop'>((resolve) => setQuestion({ kind, answer: (a) => { setQuestion(null); resolve(a); } }));
  const load = (s: ManagedStorefront) => { setSaved(s); setForm(fromShop(s)); setProblems({}); };
  const refreshStatus = async () => { const s = await api.get<ManagedStorefront>('/manage/storefront'); setSaved((x) => ({ ...x, ...checkOf(s) })); void client.invalidateQueries({ queryKey: ['selling', 'storefront'] }); };

  const save = async () => {
    const found = shopProblems(form);
    if (Object.keys(found).length) { complain(found); return; }
    setBusy(true);
    setSaid(null);
    try {
      const now = await api.get<ManagedStorefront>('/manage/storefront');
      setSaved((x) => ({ ...x, ...checkOf(now) }));
      if (shopChanged(saved, now)) {
        const a = await ask('changed');
        if (a === 'theirs') { load(now); draft.forget(); }
        if (a !== 'mine') return;
      }
      const loses = now.status === 'VERIFIED' && renamed(now, form);
      if (loses && (await ask('rename')) !== 'mine') return;
      const s = await api.put<ManagedStorefront>('/manage/storefront', toShop(form));
      load(s);
      draft.forget();
      setSaid({ tone: 'ok', text: loses ? t('savedPending') : t('saved') });
      void client.invalidateQueries({ queryKey: ['selling'] });
      // The company name also shows in the account menu.
      if (nameChanged) { void client.invalidateQueries({ queryKey: ['me'] }); router.refresh(); }
    } catch (x) {
      if (x instanceof ApiFailure && x.code === 'VALIDATION' && x.fields) complain(shopFromServer(x.fields)); else toast.fail(x);
    } finally { setBusy(false); }
  };
  const input = (k: 'foundedYear' | 'employees' | 'monthlyCapacity' | 'minOrderQty' | 'leadTimeMinDays' | 'leadTimeMaxDays', label: string) => <Field label={label} error={bad(k)}><Input className="data" inputMode="numeric" value={form[k]} onChange={(x) => edit({ [k]: x.target.value })} /></Field>;
  const pair = (k: 'names' | 'tagline' | 'about' | 'shippingPolicy' | 'returnPolicy') => ({ value: form[k], error: bad(k), onChange: (l: Locale, value: string) => edit((f) => ({ [k]: { ...f[k], [l]: value } }), k) });
  const isAi = (url: string | null) => !!url && form.aiImageUrls.includes(url);
  const declareAi = (url: string, on: boolean) => edit((f) => ({ aiImageUrls: on ? [...f.aiImageUrls, url] : f.aiImageUrls.filter((u) => u !== url) }));
  const swap = (i: number, n: number) => edit((f) => { const g = [...f.galleryUrls]; [g[i], g[n]] = [g[n]!, g[i]!]; return { galleryUrls: g }; }, 'galleryUrls');
  const name = text(form.names) || me?.org?.name || '';

  return (
    <div ref={root} className="shell pt-10 [&_:is(input,select,textarea,button)]:scroll-mt-36 [&_:is(input,select,textarea,button)]:scroll-mb-24">
      <LeaveGuard active={dirty} onLeave={draft.forget} />
      <PageHeading title={t('title')} body={t('body')} actions={<Button asChild variant="secondary"><Link href={`/suppliers/${saved.slug}`} target="_blank">{t('preview')}</Link></Button>} />
      {!canEdit && <div className="mb-8 rounded-lg bg-navy-tint px-5 py-4"><p className="font-semibold">{t('readOnlyTitle')}</p><p className="text-sm">{t('readOnlyBody')}</p></div>}
      {draft.found && canEdit && (
        <div role="status" className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-navy-tint px-5 py-4">
          <div><p className="font-semibold">{e('restoreTitle', { time: formatTime(draft.found.at, 'full', locale) })}</p><p className="text-sm">{e('restoreBody')}</p></div>
          <div className="flex gap-2"><Button size="sm" className="h-10" onClick={() => { const x = draft.found!.value; draft.forget(); setForm(x.form); setSaved((s) => ({ ...x.saved, ...checkOf(s) })); }}>{e('restore')}</Button><Button size="sm" variant="quiet" className="h-10" onClick={draft.forget}>{e('discard')}</Button></div>
        </div>
      )}
      <div className="grid gap-x-14 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label={t('sections')} className="hidden text-sm lg:block"><ul className="sticky top-36 -ml-3">{[...SECTIONS.map(([id, k]) => [id, t(k)] as const), ['verification', v('title')] as const].map(([id, label]) => <li key={id}><a href={`#${id}`} className="flex min-h-9 items-center rounded-sm px-3 text-steel hover:bg-mist hover:text-ink">{label}</a></li>)}</ul></nav>
        <div className="min-w-0">
          {/* Saving puts the stored storefront in the form, so nothing may be typed until it is there. */}
          <fieldset disabled={!canEdit} inert={busy} className="min-w-0">
            <Section id="top" title={t('top')} body={canEdit ? t('topBody') : undefined}>
              <DropArea disabled={!canEdit} onFiles={(f) => banner.add(f.slice(0, 1))} className="grid items-center gap-x-8 gap-y-5 border bg-white p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                <div className="min-w-0">
                  {logo.active ? <span className="grid size-14 place-items-center rounded-md border"><LoaderCircle className="size-6 animate-spin text-navy" aria-hidden /></span> : <StoreMark name={name} logoUrl={form.logoUrl} logoIsAi={isAi(form.logoUrl)} accent={form.accentColor} className="size-14 text-lg" />}
                  <p className="mt-4 text-xl leading-snug font-semibold break-words">{name}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">{placeText(form.city, country(form.country), locale)}{saved.status === 'VERIFIED' && !nameChanged && <Verified />}{isDemo && <Badge>{c('demo')}</Badge>}</p>
                  <p className="mt-2">{text(form.tagline)}</p>
                </div>
                <div className="relative overflow-hidden rounded-lg bg-mist max-lg:order-first">
                  {form.bannerUrl || banner.active ? <img src={banner.items.find((u) => u.state !== 'failed')?.preview ?? form.bannerUrl!} alt="" className={cn('aspect-2/1 w-full object-cover lg:aspect-3/2', banner.active && 'opacity-50')} /> : <div className="grid aspect-2/1 w-full place-items-center px-4 text-center text-sm text-steel lg:aspect-3/2">{t('bannerNone')}</div>}
                  {banner.active && <LoaderCircle className="absolute inset-0 m-auto size-7 animate-spin text-navy" aria-hidden />}
                  {isAi(form.bannerUrl) && !banner.active && <Badge className="absolute bottom-3 left-3 bg-white">{c('aiImage')}</Badge>}
                </div>
              </DropArea>
              {canEdit && (
                <div className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-[1fr_auto]">
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2"><PickButton onFiles={(f) => banner.add(f.slice(0, 1))} disabled={banner.active} data-invalid={problems.bannerUrl ? 'true' : undefined}>{form.bannerUrl ? t('changeBanner') : t('addBanner')}</PickButton>{form.bannerUrl && <Button variant="quiet" onClick={() => edit({ bannerUrl: null })}>{t('removeBanner')}</Button>}</div>
                    <p className="-mt-1 mb-1 text-xs text-steel">{t('bannerHint')}</p>
                    {form.bannerUrl && <div><Checkbox className="min-h-10" label={t('bannerAi')} checked={isAi(form.bannerUrl)} onChange={(x) => declareAi(form.bannerUrl!, x.target.checked)} /><p className="pl-7 text-xs text-steel">{photo('isAiHint')}</p></div>}
                    <div className="flex flex-wrap items-center gap-2"><PickButton onFiles={(f) => logo.add(f.slice(0, 1))} disabled={logo.active} data-invalid={problems.logoUrl ? 'true' : undefined}>{form.logoUrl ? t('changeLogo') : t('addLogo')}</PickButton>{form.logoUrl && <Button variant="quiet" onClick={() => edit({ logoUrl: null })}>{t('removeLogo')}</Button>}</div>
                    {form.logoUrl && <div><Checkbox className="min-h-10" label={t('logoAi')} checked={isAi(form.logoUrl)} onChange={(x) => declareAi(form.logoUrl!, x.target.checked)} /><p className="pl-7 text-xs text-steel">{photo('isAiHint')}</p></div>}
                    {(problems.bannerUrl || problems.logoUrl) && <Trouble>{err('photoBad')}</Trouble>}
                    <UploadStatus uploads={banner} /><UploadStatus uploads={logo} />
                  </div>
                  <div className="flex max-w-60 items-start gap-2">
                    <input type="color" aria-label={t('accent')} value={/^#[0-9a-f]{6}$/i.test(form.accentColor) ? form.accentColor : '#16305c'} onChange={(x) => edit({ accentColor: x.target.value.toUpperCase() })} className="mt-6.5 h-11 w-12 shrink-0 rounded-md border border-line-strong bg-white p-1" />
                    <Field label={t('accentCode')} hint={/^#[0-9a-f]{6}$/i.test(form.accentColor) && !readableAccent(form.accentColor) ? <span className="font-medium text-ink">{t('accentPale')}</span> : t('accentHint')} error={bad('accentColor')}><Input className="data" maxLength={7} value={form.accentColor} onChange={(x) => edit({ accentColor: x.target.value.trim() })} /></Field>
                  </div>
                </div>
              )}
            </Section>

            <Section id="company" title={t('company')}>
              <div className="flex flex-col gap-6">
                <div>
                  <LanguagePair label={t('name')} maxLength={120} disabled={isDemo} {...pair('names')} />
                  <p className={cn('mt-2 max-w-prose text-xs text-steel empty:hidden', nameChanged && saved.status === 'VERIFIED' && 'rounded-md bg-alert-tint px-3 py-2 text-sm text-ink')} aria-live="polite">{isDemo ? t('nameDemo') : saved.status === 'VERIFIED' ? (nameChanged ? t('nameChanged') : t('nameVerified')) : null}</p>
                </div>
                <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
                  <Field label={t('city')}><Input maxLength={80} value={form.city} onChange={(x) => edit({ city: x.target.value })} /></Field>
                  <Field label={t('country')} error={bad('country')}><Select value={form.country} onChange={(x) => edit({ country: x.target.value })}>{(COUNTRIES.includes(form.country) ? COUNTRIES : [form.country, ...COUNTRIES]).map((x) => <option key={x} value={x}>{country(x)}</option>)}</Select></Field>
                </div>
                <LanguagePair label={t('tagline')} maxLength={160} placeholder={t('taglineExample')} {...pair('tagline')} />
                <LanguagePair label={t('about')} hint={t('aboutHint')} rows={6} maxLength={5000} {...pair('about')} />
              </div>
            </Section>

            <Section id="facts" title={t('facts')}>
              <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">{input('foundedYear', t('founded'))}{input('employees', t('employees'))}{input('monthlyCapacity', t('capacity'))}{input('minOrderQty', t('moq'))}{input('leadTimeMinDays', t('leadMin'))}{input('leadTimeMaxDays', t('leadMax'))}</div>
            </Section>

            <Section id="abilities" title={t('abilities')}>
              <div className="grid gap-x-6 sm:grid-cols-2">{CAPABILITIES.map((k) => <Checkbox key={k} className="min-h-10" label={t(`capability.${k}`)} checked={form.capabilities.includes(k)} onChange={(x) => edit((f) => ({ capabilities: x.target.checked ? CAPABILITIES.filter((y) => y === k || f.capabilities.includes(y)) : f.capabilities.filter((y) => y !== k) }))} />)}</div>
              <div className="mt-7 grid items-start gap-x-6 gap-y-7 md:grid-cols-2">
                <TagInput label={t('certifications')} hint={t('certificationsHint', { brand: BRAND })} placeholder={t('certificationExample')} add={t('addCertification')} removeLabel={(x) => t('removeItem', { name: x })} values={form.certifications} max={20} maxLength={60} onChange={(certifications) => edit({ certifications })} />
                <div className="flex flex-col gap-2">
                  <Field label={t('markets')}><Select value="" onChange={(x) => { const add = x.target.value; if (add) edit((f) => ({ exportMarkets: [...f.exportMarkets, add] })); }}><option value="">{t('addMarket')}</option>{COUNTRIES.filter((x) => !form.exportMarkets.includes(x)).map((x) => <option key={x} value={x}>{country(x)}</option>)}</Select></Field>
                  {form.exportMarkets.length ? <Chips values={form.exportMarkets} nameOf={country} removeLabel={(x) => t('removeItem', { name: x })} onRemove={(x) => edit((f) => ({ exportMarkets: f.exportMarkets.filter((y) => y !== x) }))} /> : <p className="text-sm text-steel">{t('marketsNone')}</p>}
                </div>
              </div>
            </Section>

            <Section id="policies" title={t('policies')}>
              <div className="flex flex-col gap-6"><LanguagePair label={t('shippingPolicy')} hint={t('shippingHint')} rows={4} maxLength={5000} {...pair('shippingPolicy')} /><LanguagePair label={t('returnPolicy')} hint={t('returnHint')} rows={4} maxLength={5000} {...pair('returnPolicy')} /></div>
            </Section>

            <Section id="gallery" title={t('gallery')} body={t('galleryBody', { max: MAX_GALLERY })}>
              <DropArea disabled={!canEdit || room <= 0} onFiles={(f) => { setSkipped(Math.max(0, f.length - room)); gallery.add(f.slice(0, room)); }}>
                <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {form.galleryUrls.map((url, i) => (
                    <li key={url} className={cn('overflow-hidden rounded-md border', problems[`galleryUrls.${i}`] && 'border-alert')}>
                      <div className="relative"><img src={url} alt={photo('photo', { n: i + 1 })} loading="lazy" className="aspect-[4/3] w-full object-cover" />{isAi(url) && <Badge className="absolute bottom-2 left-2 bg-white">{c('aiImage')}</Badge>}</div>
                      {canEdit && <Checkbox className="min-h-10 border-t px-2" label={<>{t('photoAi')}<span className="sr-only">, {photo('photo', { n: i + 1 })}</span></>} checked={isAi(url)} onChange={(x) => declareAi(url, x.target.checked)} />}
                      {canEdit && <div className="grid grid-cols-3 border-t"><IconButton label={photo('earlier', { n: i + 1 })} className="h-10 w-full rounded-none" disabled={!i} onClick={() => swap(i, i - 1)}><ArrowLeft className="size-4" /></IconButton><IconButton label={photo('later', { n: i + 1 })} className="h-10 w-full rounded-none" disabled={i === form.galleryUrls.length - 1} onClick={() => swap(i, i + 1)}><ArrowRight className="size-4" /></IconButton><IconButton label={photo('remove', { n: i + 1 })} className="h-10 w-full rounded-none" onClick={() => edit((f) => ({ galleryUrls: f.galleryUrls.filter((x) => x !== url) }), 'galleryUrls')}><Trash2 className="size-4" /></IconButton></div>}
                      {problems[`galleryUrls.${i}`] && <div className="p-2"><Trouble>{err('photoBad')}</Trouble></div>}
                    </li>
                  ))}
                  {gallery.items.filter((u) => u.state !== 'failed').map((u) => <li key={u.key} className="relative overflow-hidden rounded-md border"><img src={u.preview} alt="" className="aspect-[4/3] w-full object-cover opacity-50" /><LoaderCircle className={cn('absolute inset-0 m-auto size-7 text-navy', u.state === 'sending' && 'animate-spin')} aria-hidden /></li>)}
                  {canEdit && room > 0 && <li className="grid min-h-32 place-items-center rounded-md border border-dashed border-line-strong p-3"><PickButton multiple size="sm" className="h-10" onFiles={(f) => { setSkipped(Math.max(0, f.length - room)); gallery.add(f.slice(0, room)); }}>{photo('add')}</PickButton></li>}
                </ul>
              </DropArea>
              <div className="mt-3 flex flex-col gap-2 empty:hidden"><UploadStatus uploads={gallery} />{skipped > 0 && <p role="status" className="text-sm text-steel">{photo('full', { count: skipped, max: MAX_GALLERY })}</p>}</div>
            </Section>

            <Section id="featured" title={t('featured')} body={t('featuredBody', { max: MAX_FEATURED })}>
              {problems.featuredProductIds && <Trouble>{err(problems.featuredProductIds)}</Trouble>}
              <FeaturedPicker ids={form.featuredProductIds} known={featured} disabled={!canEdit} onChange={(featuredProductIds) => edit({ featuredProductIds })} />
            </Section>
          </fieldset>
          <Verification shop={saved} isDemo={isDemo} canEdit={canEdit} renaming={nameChanged} onChanged={refreshStatus} />
        </div>
      </div>
      {canEdit && (
        <SaveBar said={said} dirty={dirty} state={dirty ? e('unsaved') : e('allSaved')}>{/* Never `disabled`: after a save it would drop the keyboard. */}<Button busy={busy} aria-disabled={busy || !dirty || uploading || undefined} onClick={() => { if (dirty && !uploading) void save(); }}>{c('save')}</Button></SaveBar>
      )}
      <Dialog open={question?.kind === 'changed'} onOpenChange={(o) => !o && question?.answer('stop')} title={conflict('title')} footer={<><Button variant="secondary" onClick={() => question?.answer('theirs')}>{conflict('theirs')}</Button><Button onClick={() => question?.answer('mine')}>{conflict('mine')}</Button></>}><p>{conflict('shop')}</p></Dialog>
      <Dialog open={question?.kind === 'rename'} onOpenChange={(o) => !o && question?.answer('stop')} title={t('renameTitle')} footer={<><Button variant="quiet" onClick={() => question?.answer('stop')}>{c('cancel')}</Button><Button onClick={() => question?.answer('mine')}>{t('renameConfirm')}</Button></>}><p>{t('nameChanged')}</p></Dialog>
    </div>
  );
}

'use client';
import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProductCard, SupplierCard } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { IconButton } from '@/components/ui/button';
import { useSaved } from './use-saved';

type Props = ({ kind: 'products'; item: ProductCard } | { kind: 'suppliers'; item: SupplierCard }) & { className?: string };
export function SaveButton({ kind, item, className }: Props) {
  const t = useTranslations('common.card');
  const saved = useSaved();
  if (!saved.canSave) return null;
  const on = saved.has(kind, item.id);
  return <IconButton label={on ? t('unsave') : t('save')} aria-pressed={on} className={className} onClick={() => void saved.set(kind, item as never, !on)}><Heart className={cn('size-5', on && 'fill-navy text-navy')} /></IconButton>;
}

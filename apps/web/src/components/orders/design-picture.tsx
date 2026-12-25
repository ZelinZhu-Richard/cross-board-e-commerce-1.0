import { useTranslations } from 'next-intl';
import type { OrderDesign } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';

/** One design of an order with its name, so nobody approves or adds a picture they cannot see. */
export function DesignPicture({ design: d }: { design: OrderDesign }) {
  const name = useTranslations('buying.order')('designName', { title: d.title, version: d.version });
  const c = useTranslations('common');
  return <>{d.image && <a href={d.image.url} target="_blank" rel="noreferrer" className="relative block"><img src={d.image.url} alt={name} className="aspect-square w-full rounded-md border bg-mist object-contain" />{d.image.isAi && <Badge className="absolute bottom-2 left-2 bg-white">{c('aiImage')}</Badge>}</a>}<div className="mt-2 text-sm font-medium wrap-anywhere">{name}</div></>;
}

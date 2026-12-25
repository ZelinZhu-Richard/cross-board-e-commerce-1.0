import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Small square photo next to a name. Decorative: the name beside it says what it is. */
export const Thumb = ({ url, className }: { url: string | null | undefined; className?: string }) =>
  url ? <img src={url.replace(/w=1200&h=1200/, 'w=160&h=160')} alt="" loading="lazy" className={cn('size-12 shrink-0 rounded-sm bg-mist object-cover', className)} />
    : <span aria-hidden className={cn('grid size-12 shrink-0 place-items-center rounded-sm bg-mist text-steel', className)}><ImageOff className="size-5" /></span>;

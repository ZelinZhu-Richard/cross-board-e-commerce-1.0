import { ImageOff } from 'lucide-react';
import type { Picture } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { AiMark } from '@/components/ui/misc';

/** Small photo next to a name, labelled when AI made it. Otherwise decorative: the name beside it says what it is. `px` is the size that is loaded. */
export function Thumb({ image, px = 160, className }: { image: Picture | null | undefined; px?: number; className?: string }) {
  const box = 'size-12 shrink-0 rounded-sm bg-mist';
  if (!image) return <span aria-hidden className={cn('grid place-items-center text-steel', box, className)}><ImageOff className="size-5" /></span>;
  return <span className={cn('relative block overflow-hidden', box, className)}><img src={image.url.replace('w=1200&h=1200', `w=${px}&h=${px}`)} alt="" loading="lazy" className="size-full object-cover" />{image.isAi && <AiMark />}</span>;
}

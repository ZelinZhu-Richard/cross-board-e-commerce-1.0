import type { OrderRow, OrderStage } from '@zelo/shared';

/** The step this supplier has to take now. Null while the order waits for the buyer. */
export const supplierStep = ({ next }: Pick<OrderRow, 'next'>): OrderStage | null => (next?.kind === 'STAGE' && next.side === 'SUPPLIER' ? next.stage : null);

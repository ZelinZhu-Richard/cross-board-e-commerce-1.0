import { buildCategories, buildOrgs, buildPeople, buildProducts } from './build-catalog.js';
import { buildConversations, buildRfqs } from './build-chat.js';
import { buildCartOrders } from './build-orders.js';
import { clock, Problems } from './kit.js';

/** Every row of the demo dataset for a given moment, checked. Throws a list of all problems instead of returning bad data. */
export function buildDemo(now = new Date()) {
  const problems = new Problems();
  const at = clock(now);
  const conversations = buildConversations(at, problems);
  const orders = [...buildCartOrders(at, problems), ...conversations.flatMap((c) => c.orders)];
  const demo = {
    categories: buildCategories(), ...buildPeople(now), ...buildOrgs(now, problems), catalog: buildProducts(now, problems), rfqs: buildRfqs(now, at), conversations, orders,
  };
  const dated = [...conversations.flatMap((c) => c.messages), ...orders.flatMap((o) => [...o.events, ...o.reviews])];
  problems.expect(dated.every((r) => (r.createdAt as Date) <= now), 'dates', 'something happens in the future');
  for (const o of orders) problems.expect(o.events.every((e, i) => i === 0 || (e.createdAt as Date) >= (o.events[i - 1]!.createdAt as Date)), o.order.id!, 'stages are out of order');
  problems.stop();
  return demo;
}
export type Demo = ReturnType<typeof buildDemo>;

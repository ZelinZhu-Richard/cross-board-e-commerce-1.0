import type { MessageView } from '@zelo/shared';

/** A picture the site drew from the chat by itself. Its card has no sender, and must not pass for a message from somebody who left. */
export const isAutomatic = (m: MessageView) => m.card?.type === 'DESIGN' && m.card.version?.automatic === true;

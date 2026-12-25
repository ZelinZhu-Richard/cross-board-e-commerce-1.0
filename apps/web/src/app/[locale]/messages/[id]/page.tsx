import { Suspense } from 'react';
import { ConversationScreen } from '@/components/chat/conversation-screen';

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense><ConversationScreen key={id} id={id} /></Suspense>;
}

/** Conversation route: the full-screen thread (features/chat/ConversationThread). */
import { useLocalSearchParams } from 'expo-router';

import { RequireSignIn } from '@/auth/RequireSignIn';
import { ConversationThread } from '@/features/chat/ConversationThread';
import NotFoundScreen from '@/app/+not-found';
import { LITE } from '@/lib/edition';

function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequireSignIn>
      <ConversationThread conversationId={Number(id) || 0} />
    </RequireSignIn>
  );
}

// Left out of the lite build (lib/edition.ts): the address is not found there.
export default LITE ? NotFoundScreen : ConversationScreen;

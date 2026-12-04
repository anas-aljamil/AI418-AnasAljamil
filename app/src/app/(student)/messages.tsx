import NotFoundScreen from '@/app/+not-found';
import { ConversationsScreen } from '@/features/chat/ConversationsScreen';
import { LITE } from '@/lib/edition';

// Left out of the lite build (lib/edition.ts): the address is not found there.
export default LITE ? NotFoundScreen : ConversationsScreen;

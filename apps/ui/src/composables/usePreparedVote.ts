import { Choice } from '@/types';

type PreparedVote = { proposal: string; choice: Choice; reason: string };

// A vote a browser agent prepared, for the proposal page to open in its vote
// dialog and the person to confirm. Kept in memory, never in the URL
const preparedVote = ref<PreparedVote | null>(null);

export function usePreparedVote() {
  return { preparedVote };
}

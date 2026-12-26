import { submitScore } from './api';
import { useGame } from './store';

/** Retry leaderboard submissions that failed while offline. */
export async function flushPendingScores(): Promise<void> {
  const { pending, dropPending } = useGame.getState();
  for (const p of pending) {
    try {
      await submitScore(p.payload);
      dropPending(p.id);
    } catch {
      break;
    }
  }
}

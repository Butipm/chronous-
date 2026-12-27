/**
 * Whether removing the (negative) amount would take the timer past zero.
 * The server then finishes the event immediately, which can trigger its end action
 */
export function wouldFinishEvent(current: number | null, amount: number): boolean {
  if (current === null || amount >= 0) {
    return false;
  }
  return current + amount < 0;
}

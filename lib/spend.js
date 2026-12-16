// Tracks what this app has spent today (UTC) and enforces the daily limit from .env.
// The whole product runs on one MoltMentions account, so the limit protects the shared balance.
export function createSpendTracker({ capMicros, now = () => Date.now() }) {
  let day = "";
  let spent = 0;

  const roll = () => {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      spent = 0;
    }
  };

  return {
    capMicros,
    record(micros) {
      roll();
      spent += micros;
    },
    spentMicros() {
      roll();
      return spent;
    },
    remainingMicros() {
      roll();
      return Math.max(0, capMicros - spent);
    },
  };
}

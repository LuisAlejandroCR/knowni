// otp-wait.ts: turns Cavos's rate-limited code request into seconds to wait.
// The kit surfaces "... -> 429 {json}" as an Error message; anything else,
// or a 429 without a positive wait_seconds, is not a wait.

export function otpWaitSeconds(error: unknown): number | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const match = /-> 429 (\{.*\})\s*$/s.exec(message);
  if (match === null) return undefined;
  try {
    const seconds = (JSON.parse(match[1]) as { wait_seconds?: unknown }).wait_seconds;
    return typeof seconds === "number" && seconds > 0 ? Math.ceil(seconds) : undefined;
  } catch {
    return undefined;
  }
}

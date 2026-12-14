type AttemptRecord = {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
};

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout after max failures
const MAX_FAILURES = 5;

const store = new Map<string, AttemptRecord>();

function pruneExpired(now: number) {
  if (store.size < 200) return;
  for (const [key, rec] of store.entries()) {
    if (rec.lockedUntil <= now && now - rec.firstFailureAt > WINDOW_MS) {
      store.delete(key);
    }
  }
}

export function checkLoginRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  pruneExpired(now);
  const rec = store.get(key);
  if (!rec) {
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: MAX_FAILURES };
  }
  if (rec.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((rec.lockedUntil - now) / 1000),
      remainingAttempts: 0,
    };
  }
  if (now - rec.firstFailureAt > WINDOW_MS) {
    store.delete(key);
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: MAX_FAILURES };
  }
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILURES - rec.failures),
  };
}

export function recordLoginFailure(key: string): {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const prev = store.get(key);
  let failures = 1;
  let firstFailureAt = now;

  if (prev && now - prev.firstFailureAt <= WINDOW_MS) {
    failures = prev.failures + 1;
    firstFailureAt = prev.firstFailureAt;
  }

  const locked = failures >= MAX_FAILURES;
  const lockedUntil = locked ? now + LOCKOUT_MS : 0;
  store.set(key, { failures, firstFailureAt, lockedUntil });

  return {
    locked,
    retryAfterSeconds: locked ? Math.ceil(LOCKOUT_MS / 1000) : 0,
    remainingAttempts: Math.max(0, MAX_FAILURES - failures),
  };
}

export function clearLoginFailures(key: string): void {
  store.delete(key);
}

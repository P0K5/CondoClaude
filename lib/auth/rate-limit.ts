const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 5;

interface RateLimitEntry { count: number; windowStart: number; }

const store = new Map<string, RateLimitEntry>();

export async function rateLimitMagicLink(email: string): Promise<void> {
  const now = Date.now();
  const entry = store.get(email);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    store.set(email, { count: 1, windowStart: now });
    return;
  }
  if (entry.count >= MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((WINDOW_MS - (now - entry.windowStart)) / 1000);
    throw new Error(`Rate limit exceeded. Please wait ${retryAfterSec} seconds.`);
  }
  entry.count += 1;
  store.set(email, entry);
}

export function getRateLimitCount(email: string): number {
  const now = Date.now();
  const entry = store.get(email);
  if (!entry || now - entry.windowStart > WINDOW_MS) return 0;
  return entry.count;
}

export function clearRateLimitStore(): void { store.clear(); }

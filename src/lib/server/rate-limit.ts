import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb, hasAdminCredentials } from '@/lib/firebase/admin';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_PER_MINUTE = 20;
const MAX_PER_DAY = 200;
const MAX_MEMORY_ENTRIES = 5000;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

interface MemoryRateBucket {
  minuteStartMs: number;
  minuteCount: number;
  dayStartMs: number;
  dayCount: number;
}

const memoryBuckets = new Map<string, MemoryRateBucket>();

function consumeMemoryRateLimit(
  docId: string,
  maxPerMinute: number,
  maxPerDay: number,
): RateLimitResult {
  const nowMs = Date.now();
  const prev = memoryBuckets.get(docId);

  let minuteStartMs = prev?.minuteStartMs ?? nowMs;
  let minuteCount = prev?.minuteCount ?? 0;
  let dayStartMs = prev?.dayStartMs ?? nowMs;
  let dayCount = prev?.dayCount ?? 0;

  if (nowMs - minuteStartMs >= MINUTE_MS) {
    minuteStartMs = nowMs;
    minuteCount = 0;
  }
  if (nowMs - dayStartMs >= DAY_MS) {
    dayStartMs = nowMs;
    dayCount = 0;
  }

  if (minuteCount >= maxPerMinute) {
    const retryAfterSeconds = Math.max(1, Math.ceil((minuteStartMs + MINUTE_MS - nowMs) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  if (dayCount >= maxPerDay) {
    const retryAfterSeconds = Math.max(60, Math.ceil((dayStartMs + DAY_MS - nowMs) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  if (prev) {
    memoryBuckets.delete(docId);
  } else if (memoryBuckets.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (oldestKey !== undefined) {
      memoryBuckets.delete(oldestKey);
    }
  }

  memoryBuckets.set(docId, {
    minuteStartMs,
    minuteCount: minuteCount + 1,
    dayStartMs,
    dayCount: dayCount + 1,
  });

  return { allowed: true, retryAfterSeconds: 0 };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export async function consumeScopedRateLimit(options: {
  key: string;
  bucket?: string;
  maxPerMinute?: number;
  maxPerDay?: number;
  memoryOnly?: boolean;
}): Promise<RateLimitResult> {
  const maxPerMinute = options.maxPerMinute ?? MAX_PER_MINUTE;
  const maxPerDay = options.maxPerDay ?? MAX_PER_DAY;
  const safeKey = options.key.replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 96) || 'anon';
  const docId = options.bucket ? `${options.bucket}_${safeKey}` : safeKey;

  if (options.memoryOnly || !hasAdminCredentials()) {
    return consumeMemoryRateLimit(docId, maxPerMinute, maxPerDay);
  }

  try {
    const db = getAdminDb();
    const ref = db.collection('rateLimits').doc(docId);
    const nowMs = Date.now();

    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? (snap.data() ?? {}) : {};

      let minuteStartMs = typeof data.minuteStartMs === 'number' ? data.minuteStartMs : nowMs;
      let minuteCount = typeof data.minuteCount === 'number' ? data.minuteCount : 0;
      let dayStartMs = typeof data.dayStartMs === 'number' ? data.dayStartMs : nowMs;
      let dayCount = typeof data.dayCount === 'number' ? data.dayCount : 0;

      if (nowMs - minuteStartMs >= MINUTE_MS) {
        minuteStartMs = nowMs;
        minuteCount = 0;
      }
      if (nowMs - dayStartMs >= DAY_MS) {
        dayStartMs = nowMs;
        dayCount = 0;
      }

      if (minuteCount >= maxPerMinute) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((minuteStartMs + MINUTE_MS - nowMs) / 1000),
        );
        return { allowed: false, retryAfterSeconds };
      }

      if (dayCount >= maxPerDay) {
        const retryAfterSeconds = Math.max(60, Math.ceil((dayStartMs + DAY_MS - nowMs) / 1000));
        return { allowed: false, retryAfterSeconds };
      }

      tx.set(ref, {
        minuteStartMs,
        minuteCount: minuteCount + 1,
        dayStartMs,
        dayCount: dayCount + 1,
        updatedAt: Timestamp.fromMillis(nowMs),
      });

      return { allowed: true, retryAfterSeconds: 0 };
    });
  } catch {
    return consumeMemoryRateLimit(docId, maxPerMinute, maxPerDay);
  }
}

export async function consumeFetchRateLimit(uid: string): Promise<RateLimitResult> {
  return consumeScopedRateLimit({
    key: uid,
    maxPerMinute: MAX_PER_MINUTE,
    maxPerDay: MAX_PER_DAY,
  });
}

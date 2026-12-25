import { take } from './account.ts';
import { kstDate } from './outfit.ts';

const DAY = 86_400_000;

// 유료 호출 전에 부릅니다. 한 사람의 한도와 서비스 전체 한도를 모두 지켜야 true입니다.
export async function spendAiCalls(
  db: D1Database, userId: number, calls: number,
  userLimit = Number(process.env.AI_USER_DAILY_LIMIT || 10),
  totalLimit = Number(process.env.AI_DAILY_LIMIT || 50),
) {
  const today = kstDate();
  return await take(db, `ai:${today}:${userId}`, calls, userLimit, DAY)
    && await take(db, `ai:${today}`, calls, totalLimit, DAY);
}

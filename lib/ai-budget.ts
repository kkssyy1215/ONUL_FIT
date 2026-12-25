import { kstDate } from './outfit.ts';

const spent = { date: '', calls: 0 };

// shortcut: 서버 인스턴스마다 따로 세는 하루 한도입니다. 여러 인스턴스로 운영하면 KV 같은 공용 저장소로 옮겨야 합니다.
export function spendAiCalls(calls: number, limit = Number(process.env.AI_DAILY_LIMIT || 50)) {
  const today = kstDate();
  if (spent.date !== today) Object.assign(spent, { date: today, calls: 0 });
  if (spent.calls + calls > limit) return false;
  spent.calls += calls;
  return true;
}

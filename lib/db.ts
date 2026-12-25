import { env } from 'cloudflare:workers';
import { schema } from './account';

let ready: Promise<unknown> | undefined;

// shortcut: 표가 없으면 첫 요청에서 만듭니다. 이미 있는 표의 열을 바꾸게 되면 drizzle 마이그레이션으로 옮겨야 합니다.
export async function getDb() {
  const db = (env as { DB?: D1Database }).DB;
  if (!db) throw new Error('D1 데이터베이스(DB)가 연결되지 않았습니다.');
  ready ??= db.batch(schema.map((sql) => db.prepare(sql))).catch((error) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return db;
}

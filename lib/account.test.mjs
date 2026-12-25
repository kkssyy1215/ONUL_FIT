import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { currentUser, endSession, schema, signIn, signUp, startSession, take } from './account.ts';
import { spendAiCalls } from './ai-budget.ts';
import { listItems, uniqueName } from './closet.ts';

function openDb() {
  const sqlite = new DatabaseSync(':memory:');
  const prepare = (sql) => {
    const statement = sqlite.prepare(sql);
    const run = (...args) => ({
      first: async () => statement.get(...args) ?? null,
      all: async () => ({ results: statement.all(...args) }),
      run: async () => statement.run(...args),
    });
    return { ...run(), bind: run };
  };
  schema.forEach((sql) => sqlite.exec(sql));
  return { prepare, batch: (list) => Promise.all(list.map((item) => item.run())) };
}

const request = (cookie, init = {}) => new Request('https://onul.test/', { ...init, headers: { ...(cookie && { cookie: cookie.split(';')[0] }), ...init.headers } });

test('가입, 로그인, 로그아웃', async () => {
  const db = openDb();
  const user = await signUp(db, 'tester', 'correct horse');
  assert.equal(user.login, 'tester');
  assert.equal(await signUp(db, 'tester', 'another pass'), null);
  assert.equal(await signIn(db, 'tester', 'wrong horse'), null);
  assert.equal(await signIn(db, 'nobody', 'correct horse'), null);
  assert.equal((await signIn(db, 'tester', 'correct horse')).id, user.id);

  const cookie = await startSession(db, request(), user.id);
  assert.match(cookie, /HttpOnly; SameSite=Lax; .*Secure/);
  assert.equal((await currentUser(db, request(cookie))).id, user.id);
  assert.equal(await currentUser(db, request()), null);
  assert.equal(await currentUser(db, request(cookie, { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } })), null);
  const stored = await db.prepare('SELECT token_hash FROM sessions').first();
  assert.ok(!cookie.includes(stored.token_hash));
  await endSession(db, request(cookie));
  assert.equal(await currentUser(db, request(cookie)), null);
});

test('한도는 넘지 않고 시간이 지나면 다시 센다', async () => {
  const db = openDb();
  assert.equal(await take(db, 'a', 2, 3), true);
  assert.equal(await take(db, 'a', 2, 3), false);
  assert.equal(await take(db, 'a', 1, 3), true);
  assert.equal(await take(db, 'a', 1, 3), false);
  assert.equal(await take(db, 'b', 3, 3, -1), true);
  assert.equal(await take(db, 'b', 3, 3), true);
});

test('AI 호출은 개인 한도와 전체 한도를 모두 지킨다', async () => {
  const db = openDb();
  assert.equal(await spendAiCalls(db, 1, 2, 2, 3), true);
  assert.equal(await spendAiCalls(db, 1, 1, 2, 3), false);
  assert.equal(await spendAiCalls(db, 2, 1, 2, 3), true);
  assert.equal(await spendAiCalls(db, 3, 1, 2, 3), false);
});

test('옷장은 주인의 옷만 보여준다', async () => {
  const db = openDb();
  const add = db.prepare('INSERT INTO items (user_id, name, category, color, style, warmth_level, activity, waterproof, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  await add.bind(1, '니트', '상의', '#111111', '["미니멀"]', 3, '[]', 0, 'data:x').run();
  await add.bind(2, '코트', '아우터', '#222222', '[]', 5, '[]', 1, null).run();
  const [item, ...rest] = await listItems(db, 1);
  assert.equal(rest.length, 0);
  assert.deepEqual([item.name, item.styleTags, item.waterproof, item.photo], ['니트', ['미니멀'], false, '/api/wardrobe/photo/?id=1']);
  assert.equal(uniqueName('니트', ['니트', '니트 2']), '니트 3');
});

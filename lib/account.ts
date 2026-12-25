// 회원, 로그인 세션, 사용 한도를 D1에 저장합니다. db를 인자로 받아 테스트에서는 SQLite로 바꿔 끼웁니다.
export type User = { id: number; login: string; prefs: string };

export const schema = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL, hash TEXT NOT NULL, prefs TEXT NOT NULL DEFAULT '{}')`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL,
    category TEXT NOT NULL, color TEXT NOT NULL, style TEXT NOT NULL, warmth_level INTEGER NOT NULL,
    activity TEXT NOT NULL, waterproof INTEGER NOT NULL, photo TEXT)`,
  'CREATE INDEX IF NOT EXISTS items_user ON items (user_id)',
  'CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL)',
];

const HOUR = 3_600_000;
const SESSION_DAYS = 30;
const COOKIE = 'onul_session';
// Cloudflare Workers의 PBKDF2 반복 횟수 상한이 100,000회입니다.
const ITERATIONS = 100_000;

const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
const randomHex = (size: number) => toHex(crypto.getRandomValues(new Uint8Array(size)));
const sha256 = async (text: string) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

async function hashPassword(password: string, salt: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return toHex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: ITERATIONS }, key, 256,
  ));
}

// 한도 안이면 사용량을 더하고 true를 돌려줍니다. 한 문장으로 처리해 동시에 요청해도 한도를 넘지 않습니다.
export async function take(db: D1Database, key: string, amount: number, limit: number, ttl = HOUR) {
  if (amount > limit) return false;
  const now = Date.now();
  const row = await db.prepare(
    `INSERT INTO counters (key, n, expires) VALUES (?1, ?2, ?3)
     ON CONFLICT (key) DO UPDATE SET
       n = CASE WHEN expires <= ?4 THEN ?2 ELSE n + ?2 END,
       expires = CASE WHEN expires <= ?4 THEN ?3 ELSE expires END
     WHERE expires <= ?4 OR n + ?2 <= ?5
     RETURNING n`,
  ).bind(key, amount, now + ttl, now, limit).first();
  return row !== null;
}

export async function signUp(db: D1Database, login: string, password: string) {
  const salt = randomHex(16);
  return db.prepare(
    'INSERT INTO users (login, salt, hash) VALUES (?, ?, ?) ON CONFLICT (login) DO NOTHING RETURNING id, login, prefs',
  ).bind(login, salt, await hashPassword(password, salt)).first<User>();
}

export async function signIn(db: D1Database, login: string, password: string) {
  const row = await db.prepare('SELECT id, login, prefs, salt, hash FROM users WHERE login = ?')
    .bind(login).first<User & { salt: string; hash: string }>();
  // 없는 아이디도 같은 시간이 걸리게 해서 가입 여부를 추측하지 못하게 합니다.
  const hash = await hashPassword(password, row?.salt ?? 'no-such-user');
  if (!row || hash !== row.hash) return null;
  return { id: row.id, login: row.login, prefs: row.prefs };
}

const cookie = (request: Request, value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;

const readToken = (request: Request) =>
  request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`))?.[1];

export async function startSession(db: D1Database, request: Request, userId: number) {
  const token = randomHex(32);
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now),
    db.prepare('DELETE FROM counters WHERE expires <= ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)')
      .bind(await sha256(token), userId, now + SESSION_DAYS * 24 * HOUR),
  ]);
  return cookie(request, token, SESSION_DAYS * 86_400);
}

export async function endSession(db: D1Database, request: Request) {
  const token = readToken(request);
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return cookie(request, '', 0);
}

// 다른 사이트에서 보낸 변경 요청은 로그인 쿠키가 붙어 있어도 거절합니다.
export const isCrossSite = (request: Request) =>
  request.method !== 'GET' && !['same-origin', 'none', null].includes(request.headers.get('sec-fetch-site'));

export async function currentUser(db: D1Database, request: Request) {
  const token = readToken(request);
  if (!token || isCrossSite(request)) return null;
  return db.prepare(
    'SELECT users.id, login, prefs FROM sessions JOIN users ON users.id = user_id WHERE token_hash = ? AND expires > ?',
  ).bind(await sha256(token), Date.now()).first<User>();
}

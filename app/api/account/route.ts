import { currentUser, endSession, isCrossSite, signIn, signUp, startSession, take, type User } from '@/lib/account';
import { getDb } from '@/lib/db';

const MAX_PREFS = 200_000;

const fail = (message: string, status: number) => Response.json({ message }, { status });
const profile = (user: User) => ({ login: user.login, prefs: JSON.parse(user.prefs) as unknown });

export async function GET(request: Request) {
  try {
    const user = await currentUser(await getDb(), request);
    return Response.json({ user: user && profile(user) });
  } catch (error) {
    console.error('Account API error', error);
    return fail('로그인 상태를 확인하지 못했어요.', 503);
  }
}

export async function POST(request: Request) {
  try {
    if (isCrossSite(request)) return fail('허용되지 않은 요청이에요.', 403);
    const input = await request.json().catch(() => null) as { action?: unknown; login?: unknown; password?: unknown } | null;
    const login = typeof input?.login === 'string' ? input.login.trim().toLowerCase() : '';
    const password = typeof input?.password === 'string' ? input.password : '';
    const isSignUp = input?.action === 'signup';
    if (!/^[a-z0-9_]{4,20}$/.test(login)) return fail('아이디는 영문 소문자, 숫자, 밑줄로 4~20자예요.', 400);
    if (password.length < 8 || password.length > 128) return fail('비밀번호는 8자 이상이에요.', 400);

    const db = await getDb();
    const ip = request.headers.get('cf-connecting-ip') ?? 'local';
    const allowed = isSignUp
      ? await take(db, `signup:${ip}`, 1, 10)
      : await take(db, `login:${ip}:${login}`, 1, 10) && await take(db, `login:${login}`, 1, 50);
    if (!allowed) return fail('시도가 너무 많아요. 한 시간 뒤에 다시 해 주세요.', 429);

    const user = isSignUp ? await signUp(db, login, password) : await signIn(db, login, password);
    if (!user) return isSignUp ? fail('이미 쓰고 있는 아이디예요.', 409) : fail('아이디 또는 비밀번호가 맞지 않아요.', 401);
    return Response.json({ user: profile(user) }, { headers: { 'Set-Cookie': await startSession(db, request, user.id) } });
  } catch (error) {
    console.error('Account API error', error);
    return fail('지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.', 503);
  }
}

export async function PUT(request: Request) {
  try {
    const db = await getDb();
    const user = await currentUser(db, request);
    if (!user) return fail('로그인이 필요해요.', 401);
    const { prefs } = await request.json().catch(() => ({})) as { prefs?: unknown };
    const text = JSON.stringify(prefs);
    if (!text?.startsWith('{') || text.length > MAX_PREFS) return fail('저장할 수 없는 설정이에요.', 400);
    await db.prepare('UPDATE users SET prefs = ? WHERE id = ?').bind(text, user.id).run();
    return Response.json({ ok: true });
  } catch (error) {
    console.error('Account API error', error);
    return fail('설정을 저장하지 못했어요.', 503);
  }
}

export async function DELETE(request: Request) {
  try {
    if (isCrossSite(request)) return fail('허용되지 않은 요청이에요.', 403);
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': await endSession(await getDb(), request) } });
  } catch (error) {
    console.error('Account API error', error);
    return fail('로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.', 503);
  }
}

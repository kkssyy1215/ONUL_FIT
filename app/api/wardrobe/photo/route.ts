import { currentUser } from '@/lib/account';
import { getDb } from '@/lib/db';

// 사진은 올린 사람에게만 보여줍니다.
export async function GET(request: Request) {
  const db = await getDb();
  const user = await currentUser(db, request);
  const row = user && await db.prepare('SELECT photo FROM items WHERE id = ? AND user_id = ?')
    .bind(Number(new URL(request.url).searchParams.get('id')), user.id).first<{ photo: string | null }>();
  if (!row?.photo) return new Response(null, { status: 404 });
  return new Response(Buffer.from(row.photo.split(',')[1], 'base64'), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
  });
}

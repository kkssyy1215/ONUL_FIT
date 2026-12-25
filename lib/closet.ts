type Row = {
  id: number; name: string; category: string; color: string; style: string;
  warmth_level: number; activity: string; waterproof: number; has_photo: number;
};

export async function listItems(db: D1Database, userId: number) {
  const { results } = await db.prepare(
    `SELECT id, name, category, color, style, warmth_level, activity, waterproof, photo IS NOT NULL AS has_photo
     FROM items WHERE user_id = ? ORDER BY id DESC`,
  ).bind(userId).all<Row>();
  return results.map((row) => ({
    id: String(row.id),
    name: row.name,
    category: row.category,
    color: row.color,
    styleTags: JSON.parse(row.style) as string[],
    warmthLevel: row.warmth_level,
    activityTags: JSON.parse(row.activity) as string[],
    waterproof: row.waterproof === 1,
    selected: true,
    photo: row.has_photo ? `/api/wardrobe/photo/?id=${row.id}` : undefined,
  }));
}

// 추천 결과가 옷 이름으로 연결되므로 한 옷장 안에서는 이름이 겹치지 않아야 합니다.
export function uniqueName(name: string, taken: string[]) {
  let next = name;
  for (let count = 2; taken.includes(next); count++) next = `${name} ${count}`;
  return next;
}

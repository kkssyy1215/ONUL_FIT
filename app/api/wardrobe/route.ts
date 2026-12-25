import { currentUser } from '@/lib/account';
import { spendAiCalls } from '@/lib/ai-budget';
import { getDb } from '@/lib/db';
import { listItems, uniqueName } from '@/lib/closet';
import { resilientFetch } from '@/lib/resilient-fetch';

type WardrobeItem = {
  id: string;
  name: string;
  category: string;
  color: string;
  styleTags: string[];
  warmthLevel: number;
  activityTags: string[];
  waterproof: boolean;
  selected: boolean;
  photo?: string;
};

type WardrobeResult = {
  success: boolean;
  message: string;
  wardrobeItems: WardrobeItem[];
  wardrobeCount: number;
};

type WardrobeInputItem = {
  name: string;
  category: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function asStringArray(value: unknown) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [value.trim()];
  } catch {
    return [value.trim()];
  }
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.length > 0 ? asBoolean(value[0], fallback) : fallback;
  }
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return fallback;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    const normalized = text.toLowerCase();
    if (['true', '1', 'yes', 'y', '네'].includes(normalized)) return true;
    if (['false', '0', 'no', 'n', '', '아니요'].includes(normalized)) return false;

    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed !== value) return asBoolean(parsed, fallback);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function parseJsonOrText(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function getRequestId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (!isRecord(value)) return null;

  for (const key of ['request_id', 'requestId', 'transaction_id', 'transactionId']) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return null;
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

async function runWardrobeAbility(
  endpoint: string,
  apiKey: string,
  params: Record<string, unknown>,
) {
  // Workerd/Vinext의 URLSearchParams·FormData 직렬화는 Agentria에서
  // 간헐적으로 500을 일으킬 수 있어 multipart 본문을 직접 만듭니다.
  const boundary = `----onul-fit-wardrobe-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const headers = {
    'X-API-KEY': apiKey,
    'Content-Type': `multipart/form-data; boundary=${boundary}`,
  };
  const formBody = [
    `--${boundary}\r\n`,
    'Content-Disposition: form-data; name="params_json"\r\n\r\n',
    JSON.stringify(params),
    `\r\n--${boundary}--\r\n`,
  ].join('');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let runResponse: Response;

  try {
    runResponse = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: formBody,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  const runText = await runResponse.text();
  if (!runResponse.ok) {
    throw new Error(`Wardrobe API error ${runResponse.status}: ${runText.slice(0, 240)}`);
  }

  const runBody = parseJsonOrText(runText);
  const requestId = getRequestId(runBody);
  if (!requestId) return runBody;

  const statusEndpoint = endpoint.replace(/\/+$/, '');
  const deadline = Date.now() + 120_000;
  let serverErrors = 0;

  while (Date.now() < deadline) {
    const statusResponse = await resilientFetch(
      `${statusEndpoint}/${encodeURIComponent(requestId)}/status`,
      { method: 'GET', headers },
      { timeoutMs: 8_000, retries: 0 },
    );
    const statusText = await statusResponse.text();

    if (!statusResponse.ok) {
      // 정상 실행 중에도 상태 조회가 일시적으로 500을 반환할 수 있습니다.
      if (statusResponse.status === 404 || (statusResponse.status >= 500 && ++serverErrors <= 5)) {
        await delay(1_000);
        continue;
      }
      throw new Error(
        `Wardrobe status error ${statusResponse.status}: ${statusText.slice(0, 240)}`,
      );
    }

    const statusBody = parseJsonOrText(statusText);
    if (!isRecord(statusBody)) return statusBody;

    const statusValue = statusBody.status;
    const status = typeof statusValue === 'string' ? statusValue.toUpperCase() : '';
    if (status === 'COMPLETED' || status === 'SUCCESS' || status === 'SUCCEEDED') {
      return statusBody.results ?? statusBody.result ?? statusBody;
    }
    if (status === 'FAILURE' || status === 'FAILED' || status === 'CANCELED') {
      const reason = statusBody.failure_reason ?? statusBody.message;
      throw new Error(typeof reason === 'string' ? reason : `Wardrobe execution ${status}`);
    }

    await delay(1_000);
  }

  throw new Error('옷장 API 응답 대기 시간이 초과되었습니다.');
}

async function runWardrobeThroughNodeProxy(
  proxyUrl: string,
  params: Record<string, unknown>,
) {
  const response = await resilientFetch(
    `${proxyUrl.replace(/\/+$/, '')}/run`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ability: 'wardrobe', params }),
    },
    { timeoutMs: 180_000, retries: 0 },
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Wardrobe proxy error ${response.status}: ${text.slice(0, 240)}`);
  }

  return parseJsonOrText(text);
}

function findWardrobeResult(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 8 || value == null) return null;

  if (typeof value === 'string') {
    return findWardrobeResult(parseJsonOrText(value), depth + 1);
  }

  if (Array.isArray(value)) {
    const namedOutput = value.find(
      (item) => isRecord(item) && (item.name === 'result' || item.name === 'finalResponse'),
    );
    if (namedOutput && isRecord(namedOutput)) {
      return findWardrobeResult(namedOutput.value, depth + 1);
    }

    for (const item of value) {
      const found = findWardrobeResult(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (!isRecord(value)) return null;
  if (Array.isArray(value.wardrobeItems) || Array.isArray(value.wardrobe_items)) return value;

  for (const key of ['result', 'output', 'data', 'results', 'value']) {
    const found = findWardrobeResult(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function normalizeWardrobeResult(raw: unknown): WardrobeResult {
  const result = findWardrobeResult(raw);
  if (!result) throw new Error('옷장 API 결과에서 wardrobeItems를 찾지 못했습니다.');

  // analyze_only로 부르면 저장 없이 분석한 옷만 analyzedItems로 돌아옵니다.
  const rawItems = Array.isArray(result.analyzedItems)
    ? result.analyzedItems
    : Array.isArray(result.wardrobeItems)
    ? result.wardrobeItems
    : Array.isArray(result.wardrobe_items)
      ? result.wardrobe_items
      : [];
  const wardrobeItems = rawItems.flatMap((value): WardrobeItem[] => {
    if (!isRecord(value)) return [];

    const id = asText(value.id) || (typeof value.index === 'number' ? String(value.index) : '');
    const name = asText(value.name);
    const category = asText(value.category);
    if (!id || !name || !category) return [];

    const warmth = Number(value.warmthLevel ?? value.warmth_level);
    return [{
      id,
      name,
      category,
      color: asText(value.color, '#A0A0A0'),
      styleTags: asStringArray(value.styleTags ?? value.style_tags ?? value.style),
      warmthLevel: Number.isFinite(warmth) ? Math.max(1, Math.min(5, Math.round(warmth))) : 3,
      activityTags: asStringArray(value.activityTags ?? value.activity_tags ?? value.activity),
      waterproof: asBoolean(value.waterproof),
      selected: asBoolean(value.selected, true),
    }];
  });

  return {
    success: result.success !== false,
    message: asText(result.message, '옷장을 업데이트했습니다.'),
    wardrobeItems,
    wardrobeCount: wardrobeItems.length,
  };
}

function getWardrobeApiConfig() {
  return {
    endpoint: process.env.AGENTRIA_WARDROBE_API_URL,
    apiKey:
      process.env.AGENTRIA_WARDROBE_API_KEY ||
      process.env.AGENTRIA_API_KEY,
    nodeProxyUrl: process.env.AGENTRIA_NODE_PROXY_URL,
  };
}

async function callWardrobe(params: Record<string, unknown>) {
  const { endpoint, apiKey, nodeProxyUrl } = getWardrobeApiConfig();
  if (!endpoint || !apiKey) throw new Error('옷장 API 연결 정보가 설정되지 않았습니다.');
  return normalizeWardrobeResult(nodeProxyUrl
    ? await runWardrobeThroughNodeProxy(nodeProxyUrl, params)
    : await runWardrobeAbility(endpoint, apiKey, params));
}

const allowedCategories = ['상의', '하의', '아우터', '신발', '액세서리'];
const MAX_ITEMS = 150;
const MAX_PHOTO = 1_500_000;

// 예시 옷장은 누구에게나 같으므로 방문할 때마다 Agentria를 부르지 않고 10분 동안 다시 씁니다.
let sample: { data: WardrobeResult; expires: number } | undefined;

const fail = (message: string, status: number) => Response.json({ message }, { status });
const compact = (text: string) => text.replace(/\s/g, '').toLowerCase();
const listResult = (wardrobeItems: WardrobeItem[], message = '') => Response.json({
  data: { success: true, message, wardrobeItems, wardrobeCount: wardrobeItems.length },
});

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const user = await currentUser(db, request);
    if (user) return listResult(await listItems(db, user.id));
    // 로그인 전에는 Agentria 저장소의 옷을 읽기 전용 예시 옷장으로 보여줍니다. AI 분석은 부르지 않습니다.
    if (!sample || sample.expires < Date.now()) {
      sample = { data: await callWardrobe({ items: [] }), expires: Date.now() + 600_000 };
    }
    return Response.json({ data: sample.data });
  } catch (error) {
    console.error('Wardrobe list API error', error);
    return fail('옷장을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 502);
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const user = await currentUser(db, request);
    if (!user) return fail('로그인하면 내 옷을 등록할 수 있어요.', 401);

    const input = await request.json().catch(() => ({})) as { items?: unknown; photo?: unknown };
    const photo = typeof input.photo === 'string' ? input.photo : undefined;
    const items: Array<{ image: string } | WardrobeInputItem> = [];
    const owned = await listItems(db, user.id);
    const names = owned.map((item) => item.name);

    if (photo !== undefined) {
      if (photo.length > MAX_PHOTO || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo)) return fail('이 사진은 등록할 수 없어요. 다른 사진을 골라 주세요.', 400);
      items.push({ image: photo });
    } else {
      const rawItems = Array.isArray(input.items) ? input.items : [];
      if (rawItems.length === 0 || rawItems.length > 5) return fail('옷은 한 번에 1벌부터 5벌까지 추가할 수 있어요.', 400);
      const taken = new Set(names.map(compact));
      for (const value of rawItems) {
        const name = isRecord(value) ? asText(value.name).slice(0, 80) : '';
        const category = isRecord(value) ? asText(value.category) : '';
        if (!name || !allowedCategories.includes(category)) return fail('모든 옷의 이름과 종류를 입력해 주세요.', 400);
        if (taken.has(compact(name))) return fail(`'${name}'은(는) 이미 옷장에 있거나 두 번 입력했어요.`, 409);
        taken.add(compact(name));
        items.push({ name, category });
      }
    }
    if (owned.length + items.length > MAX_ITEMS) return fail(`옷장에는 ${MAX_ITEMS}벌까지 넣을 수 있어요.`, 409);
    if (!await spendAiCalls(db, user.id, items.length)) return fail('오늘 쓸 수 있는 AI 분석을 모두 사용했어요. 내일 다시 등록해 주세요.', 429);

    const { wardrobeItems: analyzed } = await callWardrobe({ items, analyze_only: true });
    if (analyzed.length === 0) {
      return fail(photo ? '사진에서 옷을 찾지 못했어요. 한 벌이 잘 보이게 다시 찍어 주세요.' : '옷을 분석하지 못했어요. 이름을 조금 더 자세히 적어 주세요.', 422);
    }

    const added = analyzed.map((item) => {
      const typed = items[Number(item.id)];
      // 직접 적은 이름은 그대로 두고, 사진은 AI가 지은 이름이 겹치면 번호를 붙입니다.
      const name = typed && 'name' in typed ? typed.name : uniqueName(item.name, names);
      return { ...item, name, color: /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : '#A0A0A0' };
    });
    await db.batch(added.map((item) => db.prepare(
      `INSERT INTO items (user_id, name, category, color, style, warmth_level, activity, waterproof, photo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      user.id, item.name, item.category, item.color, JSON.stringify(item.styleTags), item.warmthLevel,
      JSON.stringify(item.activityTags), item.waterproof ? 1 : 0, photo ?? null,
    )));

    const label = added.length === 1 ? `'${added[0].name}'을(를) ${added[0].category}에` : `${added.length}벌을 옷장에`;
    const failed = items.length - added.length;
    return listResult(await listItems(db, user.id), `${label} 넣었어요.${failed ? ` ${failed}벌은 분석하지 못했어요.` : ''}`);
  } catch (error) {
    console.error('Wardrobe API error', error);
    return fail('옷장에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.', 502);
  }
}

export async function DELETE(request: Request) {
  try {
    const db = await getDb();
    const user = await currentUser(db, request);
    if (!user) return fail('로그인이 필요해요.', 401);
    const { id } = await request.json().catch(() => ({})) as { id?: unknown };
    const row = await db.prepare('DELETE FROM items WHERE id = ? AND user_id = ? RETURNING id').bind(Number(id), user.id).first();
    if (!row) return fail('이미 삭제했거나 없는 옷이에요.', 404);
    return listResult(await listItems(db, user.id));
  } catch (error) {
    console.error('Wardrobe delete API error', error);
    return fail('옷을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.', 502);
  }
}

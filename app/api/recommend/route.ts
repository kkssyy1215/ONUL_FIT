import { currentUser } from '@/lib/account';
import { spendAiCalls } from '@/lib/ai-budget';
import { listItems } from '@/lib/closet';
import { getDb } from '@/lib/db';
import { fitKey, inferCategory } from '@/lib/outfit';
import { resilientFetch } from '@/lib/resilient-fetch';

type Essential = { name: string; reason: string; priority: 'required' | 'recommended' };
type RecommendationStrategy = 'balanced' | 'weather_first' | 'style_first';
type Recommendation = {
  combinationId: string;
  strategy: RecommendationStrategy;
  strategyLabel: string;
  complete: boolean;
  missingCategories: string[];
  headline: string;
  description: string;
  notice: string;
  matchScore: number;
  tags: string[];
  essentials: Essential[];
  outfitItems: string[];
};

type RecommendationInput = {
  weather: {
    location?: string;
    current: {
      temperature: number;
      apparentTemperature: number;
      humidity: number;
      precipitation: number;
      precipitationProbability: number;
      windSpeed: number;
      weatherCode: number;
      label: string;
      uvIndex: number;
      uvLabel: string;
      kind: string;
    };
    daily: { maxTemperature: number; minTemperature: number };
    weatherAlert?: string;
    officialAlert?: boolean;
  };
  profile: { gender: 'female' | 'male'; style: string; activity: string; sensitivity: string };
  wardrobe: Array<{
    id: string;
    name: string;
    category: string;
    color?: string;
    selected: boolean;
    warmthLevel?: number;
    waterproof?: boolean;
    styleTags?: string[];
    activityTags?: string[];
  }>;
  refreshToken?: number;
  // 유료 AI 추천은 사용자가 직접 요청했을 때만 true로 보냅니다.
  ai?: boolean;
};

const recommendationStrategies: Array<{
  combinationId: string;
  strategy: RecommendationStrategy;
  strategyLabel: string;
}> = [
  { combinationId: 'combo-1', strategy: 'balanced', strategyLabel: '균형 추천' },
  { combinationId: 'combo-2', strategy: 'weather_first', strategyLabel: '날씨 우선' },
  { combinationId: 'combo-3', strategy: 'style_first', strategyLabel: '스타일 우선' },
];

const categoryLabels: Record<string, string> = {
  top: '상의',
  bottom: '하의',
  outer: '아우터',
  shoes: '신발',
  accessory: '액세서리',
};

function categoryMatches(category: string, expected: string) {
  const aliases: Record<string, string[]> = {
    top: ['상의', 'top'],
    bottom: ['하의', 'bottom'],
    outer: ['아우터', '겉옷', 'outer'],
    shoes: ['신발', 'shoes'],
    accessory: ['액세서리', '악세서리', 'accessory'],
  };
  return aliases[expected]?.includes(category.toLowerCase()) ?? false;
}

function localRecommendation(
  input: RecommendationInput,
  variant = recommendationStrategies[0],
  rotationOffset = 0,
): Recommendation {
  const { current } = input.weather;
  const profile = input.profile;
  const rainy = current.kind === 'rain' || current.kind === 'storm' || current.precipitationProbability >= 40 || current.precipitation > 0;
  const snowCodes = [68, 71, 73, 75, 77, 85, 86];
  const snowy = current.kind === 'snow' || snowCodes.includes(current.weatherCode);
  const hot = current.apparentTemperature >= 28 || (profile.sensitivity === '더위를 많이 탐' && current.apparentTemperature >= 24);
  const cold = current.apparentTemperature <= 8 || (profile.sensitivity === '추위를 많이 탐' && current.apparentTemperature <= 12);
  const essentials: Essential[] = [];

  if (snowy) essentials.push({ name: '미끄럼 방지 신발', reason: '눈길과 결빙 구간에 대비', priority: 'required' });
  else if (rainy) essentials.push({ name: '접이식 우산', reason: `강수 확률 ${current.precipitationProbability}%`, priority: 'required' });
  if (current.uvLabel === '높음' || current.uvLabel === '매우 높음' || current.uvIndex >= 6) essentials.push({ name: '선크림', reason: `자외선 ${current.uvLabel || current.uvIndex}`, priority: 'required' });
  if (hot) essentials.push({ name: '물', reason: '높은 체감온도 대비', priority: 'recommended' });
  if (cold || snowy) essentials.push({ name: '보온 소품', reason: '낮은 체감온도 대비', priority: 'recommended' });
  if (current.windSpeed >= 8) essentials.push({ name: '바람막이', reason: '강한 바람 대비', priority: 'recommended' });
  if (essentials.length < 3) essentials.push(cold ? { name: '핫팩', reason: '오래 걸을 때 손 보온', priority: 'recommended' } : { name: '얇은 겉옷', reason: '실내외 온도 차 대비', priority: 'recommended' });
  if (essentials.length < 3) essentials.push({ name: '작은 가방', reason: '외출 준비물을 가볍게 보관', priority: 'recommended' });

  const selected = input.wardrobe.filter((item) => item.selected);
  const rotation = Math.max(0, Math.floor(input.refreshToken || 0)) * recommendationStrategies.length + rotationOffset;
  const wet = rainy || snowy;
  const warmthTarget = (current.apparentTemperature <= 0 ? 5 : current.apparentTemperature <= 8 ? 4 : current.apparentTemperature <= 16 ? 3 : current.apparentTemperature <= 23 ? 2 : 1)
    + (profile.sensitivity === '추위를 많이 탐' ? 1 : profile.sensitivity === '더위를 많이 탐' ? -1 : 0);
  const chooseOwned = (category: string, keywords: string[]) => {
    const score = (item: RecommendationInput['wardrobe'][number]) =>
      (keywords.some((keyword) => item.name.includes(keyword)) ? 2 : 0)
      + (item.styleTags?.includes(profile.style) ? (variant.strategy === 'style_first' ? 4 : 2) : 0)
      + (item.activityTags?.includes(profile.activity) ? 1 : 0)
      + (wet && item.waterproof ? (variant.strategy === 'weather_first' ? 5 : 2) : 0)
      - Math.abs((item.warmthLevel ?? 3) - warmthTarget) * (variant.strategy === 'weather_first' ? 3 : 2);
    const ranked = selected
      .filter((item) => categoryMatches(item.category, category))
      .sort((a, b) => score(b) - score(a));
    return ranked.length > 0 ? ranked[rotation % ranked.length] : undefined;
  };
  const itemName = (category: string, keywords: string[], fallback: string) => chooseOwned(category, keywords)?.name || fallback;

  let outfitItems: string[];
  let headline: string;
  let description: string;
  let seasonTag: string;

  if (snowy) {
    outfitItems = [itemName('top', ['니트', '기모', '울'], '보온 니트'), itemName('outer', ['패딩', '코트', '다운'], '보온 아우터'), itemName('bottom', ['팬츠', '바지'], '기모 긴 바지'), itemName('shoes', ['부츠', '방수'], '미끄럼 방지 신발')];
    headline = `${profile.style} 스타일로 눈길에 대비하는 코디`;
    description = `${profile.activity} 일정에 맞춰 보온성과 미끄럼 방지를 우선했어요. 눈이 녹는 구간에서는 밑창이 미끄럽지 않은 신발을 선택하세요.`;
    seasonTag = '눈·결빙';
  } else if (cold) {
    outfitItems = [itemName('top', ['니트', '울', '기모'], '보온 니트'), itemName('outer', ['패딩', '코트', '다운', '재킷'], '보온 아우터'), itemName('bottom', ['팬츠', '바지'], '긴 바지'), itemName('shoes', ['부츠', '운동화', '로퍼'], '앵클 부츠')];
    headline = `${profile.style} 스타일로 체온을 지키는 겹쳐 입기`;
    description = `${profile.activity}할 때 벗고 입기 쉬운 보온 레이어드를 구성했어요. ${profile.sensitivity === '추위를 많이 탐' ? '추위를 많이 타는 편이므로 목과 손목도 따뜻하게 보호하세요.' : '실내에서는 아우터를 벗어 체온을 조절하세요.'}`;
    seasonTag = '보온';
  } else if (hot) {
    outfitItems = [itemName('top', ['린넨', '반팔', '반소매', '셔츠'], '린넨 셔츠'), itemName('bottom', ['반바지', '팬츠', '바지'], '가벼운 하의'), itemName('shoes', ['샌들', '스니커즈', '로퍼'], '샌들')];
    headline = `${profile.style} 스타일로 시원하고 가볍게`;
    description = `${profile.activity} 일정에 맞춰 통기성과 활동성을 우선했어요. 햇볕에 오래 있으면 자외선 지수에 맞춰 선크림을 덧바르세요.`;
    seasonTag = '더운 날';
  } else if (rainy) {
    outfitItems = [itemName('top', ['니트', '긴팔', '셔츠'], '얇은 긴팔 상의'), itemName('bottom', ['팬츠', '바지'], '크롭 팬츠'), itemName('outer', ['레인', '방수', '우비'], '생활 방수 아우터'), itemName('shoes', ['방수', '부츠'], '미끄럼이 적은 신발')];
    headline = `${profile.style} 스타일로 비에 젖지 않는 ${profile.activity} 코디`;
    description = '강수 가능성을 반영해 방수 아우터와 미끄럼이 적은 신발을 우선했어요. 우산을 함께 준비하면 갑작스러운 비에도 대응할 수 있습니다.';
    seasonTag = '우천';
  } else if (current.apparentTemperature <= 16) {
    outfitItems = [itemName('top', ['긴팔', '니트', '셔츠'], '긴팔 상의'), itemName('outer', ['재킷', '가디건', '코트'], '가벼운 재킷'), itemName('bottom', ['팬츠', '바지'], '긴 바지'), itemName('shoes', ['스니커즈', '로퍼'], '스니커즈')];
    headline = `${profile.style} 스타일로 일교차에 대비`;
    description = `${profile.activity} 중 더워지면 벗을 수 있는 가벼운 겉옷을 더했어요.`;
    seasonTag = '간절기';
  } else {
    outfitItems = [itemName('top', ['반팔', '린넨', '셔츠', '니트'], '가벼운 상의'), itemName('bottom', ['팬츠', '바지'], '가벼운 하의'), itemName('shoes', ['스니커즈', '로퍼'], '편한 신발')];
    headline = `${profile.style} 스타일로 편안하게`;
    description = `${profile.activity} 일정에 맞춰 무난하고 활동하기 편한 조합을 골랐어요.`;
    seasonTag = '쾌적한 날';
  }

  const selectedCategoryCount = new Set(selected.map((item) => item.category)).size;
  const categoryCount = new Set(outfitItems).size;

  return {
    ...variant,
    complete: true,
    missingCategories: [],
    headline,
    description,
    notice: rainy ? '비가 오는 시간대에는 미끄러운 길을 주의하세요.' : hot ? '한낮의 장시간 야외 활동은 피하고 물을 자주 마시세요.' : cold ? '목과 손을 따뜻하게 감싸고 나가세요.' : '시간대별 기온을 확인하고 얇은 겉옷을 조절하세요.',
    matchScore: Math.min(98, 72 + Math.min(selected.length, 6) * 3 + Math.min(selectedCategoryCount, categoryCount) * 3),
    tags: [variant.strategyLabel, profile.style, profile.activity, seasonTag],
    essentials: essentials.slice(0, 3),
    outfitItems: Array.from(new Set(outfitItems)).slice(0, 5),
  };
}

function localRecommendations(input: RecommendationInput) {
  return recommendationStrategies.map((strategy, index) =>
    localRecommendation(input, strategy, index),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildAgentriaInput(input: RecommendationInput) {
  const location = input.weather.location || '현재 위치';

  // 에이전트리아의 날씨 표준화 Python 노드가 읽을 수 있도록
  // 웹페이지의 정규화된 날씨 데이터를 weatherText 입력 스키마로 변환합니다.
  const weatherText = JSON.stringify({
    location,
    current_units: { wind_speed_10m: 'm/s' },
    current: {
      temperature_2m: input.weather.current.temperature,
      apparent_temperature: input.weather.current.apparentTemperature,
      relative_humidity_2m: input.weather.current.humidity,
      precipitation: input.weather.current.precipitation,
      precipitation_probability: input.weather.current.precipitationProbability,
      wind_speed_10m: input.weather.current.windSpeed,
      weather_code: input.weather.current.weatherCode,
      uv_index: input.weather.current.uvIndex,
      label: input.weather.current.label,
      kind: input.weather.current.kind,
    },
    daily: {
      temperature_2m_max: [input.weather.daily.maxTemperature],
      temperature_2m_min: [input.weather.daily.minTemperature],
      precipitation_probability_max: [input.weather.current.precipitationProbability],
      uv_index_max: [input.weather.current.uvIndex],
    },
    weatherAlert: input.weather.weatherAlert || '',
    officialAlert: input.weather.officialAlert === true,
  });

  return {
    location,
    gender: input.profile.gender,
    requested_style: input.profile.style,
    activity: input.profile.activity,
    sensitivity: input.profile.sensitivity,
    avoid_item_ids: input.wardrobe.filter((item) => !item.selected).map((item) => item.id),
    // 보내지 않으면 어빌리티가 공용 예시 옷장을 읽으므로 로그인한 사람의 옷을 항상 넣습니다.
    wardrobe_items: input.wardrobe.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      color: item.color ?? '#A0A0A0',
      style: JSON.stringify(item.styleTags ?? []),
      warmth_level: item.warmthLevel ?? 3,
      activity: JSON.stringify(item.activityTags ?? []),
      waterproof: item.waterproof === true,
    })),
    weather_text: weatherText,
  };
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

async function runAgentriaAbility(
  endpoint: string,
  apiKey: string,
  params: Record<string, unknown>,
) {
  // Workerd/Vinext serializes FormData differently from Node and Agentria
  // rejects that streamed request. A string body keeps the documented
  // multipart shape while remaining identical in local and deployed workers.
  const boundary = `----onul-fit-${Date.now()}-${Math.random().toString(16).slice(2)}`;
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

  // 실행 POST는 중복 전송을 피하기 위해 공통 재시도 래퍼와 분리합니다.
  const controller = new AbortController();
  // 실행 요청은 비동기 request ID를 받을 때까지 충분히 기다립니다.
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
    throw new Error(`Agentria API error ${runResponse.status}: ${runText.slice(0, 240)}`);
  }

  const runBody = parseJsonOrText(runText);
  const requestId = getRequestId(runBody);

  // 동기 응답을 지원하는 환경에서는 받은 결과를 바로 사용합니다.
  if (!requestId) return runBody;

  const statusEndpoint = endpoint.replace(/\/+$/, '');
  // 비동기 실행 ID가 반환되면 최대 2분 동안 완료 상태를 확인합니다.
  // 실행 요청 60초 + 상태 대기 120초가 전체 상한입니다.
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
      throw new Error(`Agentria status error ${statusResponse.status}: ${statusText.slice(0, 240)}`);
    }

    const statusBody = parseJsonOrText(statusText);
    if (!isRecord(statusBody)) return statusBody;

    const statusValue = statusBody.status;
    const status = typeof statusValue === 'string' ? statusValue.toUpperCase() : '';
    if (status === 'COMPLETED' || status === 'SUCCESS' || status === 'SUCCEEDED') {
      return statusBody.results ?? statusBody.result ?? statusBody;
    }

    if (status === 'FAILURE' || status === 'FAILED' || status === 'CANCELED') {
      const failureValue = statusBody.failure_reason || statusBody.message;
      const failureMessage = typeof failureValue === 'string'
        ? failureValue
        : `Agentria execution ${status}`;
      throw new Error(failureMessage);
    }

    await delay(1_000);
  }

  throw new Error('Agentria 응답 대기 시간이 초과되었습니다.');
}

async function runAgentriaThroughNodeProxy(
  proxyUrl: string,
  params: Record<string, unknown>,
) {
  const response = await resilientFetch(
    `${proxyUrl.replace(/\/+$/, '')}/run`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params }),
    },
    { timeoutMs: 180_000, retries: 0 },
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Agentria proxy error ${response.status}: ${text.slice(0, 240)}`);
  }

  return parseJsonOrText(text);
}

type FinalResponse = {
  request?: { style?: string; activity?: string };
  risk?: { warningText?: string };
  preparation?: { items?: unknown[]; message?: string };
  recommendations?: unknown[];
  // 이전 어빌리티 응답도 배포 전환 중에는 읽을 수 있도록 유지합니다.
  outfit?: {
    title?: string;
    description?: string;
    selectedItemNames?: unknown[];
    cautionMessage?: string;
    unmatchedCategories?: unknown[];
  };
  // 실제 배포된 Agentria 어빌리티가 사용하는 현재 응답 스키마.
  risk_data?: { warning_text?: string };
  preparation_data?: { items?: unknown[]; message?: string };
  missing_item_recommendations?: unknown[];
};

function findFinalResponse(value: unknown, depth = 0): FinalResponse | null {
  if (depth > 8 || value == null) return null;

  if (typeof value === 'string') {
    return findFinalResponse(parseJsonOrText(value), depth + 1);
  }

  if (Array.isArray(value)) {
    const namedOutput = value.find(
      (item: unknown) => isRecord(item) && item.name === 'finalResponse',
    );

    if (namedOutput) return findFinalResponse(namedOutput.value, depth + 1);

    for (const item of value) {
      const found = findFinalResponse(item, depth + 1);
      if (found) return found;
    }

    return null;
  }

  if (!isRecord(value)) return null;

  if (value.recommendations || value.outfit || value.preparation || value.risk || value.preparation_data || value.risk_data) {
    return value as FinalResponse;
  }

  if (value.finalResponse !== undefined) {
    return findFinalResponse(value.finalResponse, depth + 1);
  }

  if (value.final_respons !== undefined) {
    return findFinalResponse(value.final_respons, depth + 1);
  }

  for (const key of ['output', 'result', 'data', 'results', 'value']) {
    const found = findFinalResponse(value[key], depth + 1);
    if (found) return found;
  }

  return null;
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map(String).filter((item) => item.trim().length > 0)
    : [];
}

function mapAgentriaResponse(raw: unknown, fallback: Recommendation[], wardrobe?: Array<{ name: string; category: string }>) {
  const result = findFinalResponse(raw) ?? {};

  const preparationData = isRecord(result.preparation_data) ? result.preparation_data : result.preparation;
  const preparationItems = stringArray(preparationData?.items);
  const essentials = preparationItems.length > 0
    ? preparationItems.slice(0, 3).map((name, index): Essential => ({
      name,
      reason: '',
      priority: index === 0 ? 'required' : 'recommended',
    }))
    : null;

  const riskWarningText = typeof result.risk_data?.warning_text === 'string'
    ? result.risk_data.warning_text
    : result.risk?.warningText;

  const legacyRecommendation = result.outfit
    ? [{
      combinationId: 'combo-1',
      strategy: 'balanced',
      strategyLabel: '균형 추천',
      success: true,
      outfitTitle: result.outfit.title,
      outfitDescription: result.outfit.description,
      selectedItemNames: result.outfit.selectedItemNames,
      cautionMessage: result.outfit.cautionMessage,
      unmatchedCategories: result.outfit.unmatchedCategories,
    }]
    : [];
  const rawRecommendations = Array.isArray(result.recommendations)
    ? result.recommendations
    : legacyRecommendation;

  let aiRecommendationCount = 0;
  const recommendations = recommendationStrategies.map((strategy, index) => {
    const matchedByIdentity = rawRecommendations.find((candidate) =>
      isRecord(candidate) && (
        candidate.combinationId === strategy.combinationId ||
        candidate.strategy === strategy.strategy ||
        candidate.strategyLabel === strategy.strategyLabel ||
        candidate.strategy_label === strategy.strategyLabel
      ),
    );
    const candidate = matchedByIdentity ?? rawRecommendations[index];
    const localFallback = fallback[index] ?? fallback[0];
    if (!isRecord(candidate)) return localFallback;

    // 현재 배포된 어빌리티는 items: [{item_id, item_name, category}] 형태로 옷을 반환합니다.
    const itemsField = Array.isArray(candidate.items) ? candidate.items : null;
    const selectedItemNames = itemsField
      ? itemsField
        .map((item) => (isRecord(item) && typeof item.item_name === 'string' ? item.item_name.trim() : ''))
        .filter((name) => name.length > 0)
      : stringArray(candidate.selectedItemNames);

    const reasonText = typeof candidate.reason === 'string' ? candidate.reason.trim() : '';
    const outfitTitle = typeof candidate.outfitTitle === 'string' ? candidate.outfitTitle.trim() : '';
    const outfitDescription = typeof candidate.outfitDescription === 'string' ? candidate.outfitDescription.trim() : '';

    // reason은 문장이 한두 개뿐일 때가 많아 헤드라인과 겹치기 쉬우므로,
    // 헤드라인은 핵심 아이템 이름으로 짧게 만들고 reason 전체는 설명으로만 사용합니다.
    const itemBasedHeadline = selectedItemNames.slice(0, 2).join(' · ');
    const headline = outfitTitle || (itemBasedHeadline ? `${itemBasedHeadline} 코디` : reasonText.split(/(?<=[.!?])\s/)[0] || reasonText);
    const description = outfitDescription || reasonText;

    if (!headline || selectedItemNames.length === 0) return localFallback;

    aiRecommendationCount += 1;
    const unmatchedCategories = stringArray(candidate.unmatchedCategories);
    const missingCategories = unmatchedCategories.map(
      (category) => categoryLabels[category] || category,
    );
    const complete =
      candidate.success !== false &&
      missingCategories.length === 0 &&
      selectedItemNames.length > 0;
    const numericScore = Number(candidate.matchScore);
    const matchScore = Number.isFinite(numericScore)
      ? Math.max(0, Math.min(100, Math.round(numericScore)))
      : Math.max(0, 95 - unmatchedCategories.length * 10);
    const strategyLabel = typeof candidate.strategyLabel === 'string' && candidate.strategyLabel.trim()
      ? candidate.strategyLabel.trim()
      : typeof candidate.strategy_label === 'string' && candidate.strategy_label.trim()
        ? candidate.strategy_label.trim()
        : strategy.strategyLabel;
    const cautionMessage = typeof candidate.cautionMessage === 'string'
      ? candidate.cautionMessage.trim()
      : '';

    return {
      ...strategy,
      strategyLabel,
      complete,
      missingCategories,
      headline,
      description: description || localFallback.description,
      notice: cautionMessage || riskWarningText || localFallback.notice,
      matchScore,
      tags: [strategyLabel, result.request?.style, result.request?.activity].filter(
        (value): value is string => Boolean(value),
      ),
      essentials: essentials ?? localFallback.essentials,
      outfitItems: selectedItemNames,
    };
  });

  const rawMissingItems = Array.isArray(result.missing_item_recommendations)
    ? result.missing_item_recommendations
    : [];
  type MissingItem = { name: string; category: string; reason: string; priority: 'high' | 'medium' | 'low' };
  const toPriority = (value: unknown): MissingItem['priority'] =>
    value === 'high' || value === 'medium' || value === 'low' ? value : 'medium';

  let missingItems: MissingItem[] = rawMissingItems
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item): MissingItem => ({
      name: typeof item.item_name === 'string' ? item.item_name : '',
      category: typeof item.category === 'string' ? item.category : '기타',
      reason: typeof item.reason === 'string' ? item.reason : '지금 입고 있는 옷으로는 맞추기 어려운 아이템이에요.',
      priority: toPriority(item.priority),
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, 3);

  if (missingItems.length === 0 && wardrobe && recommendations.length > 0) {
    const wardrobeNames = new Set(wardrobe.map((item) => item.name.toLowerCase()));
    const allSuggestedItems = new Set<string>();
    recommendations.forEach((rec) => {
      rec.outfitItems.forEach((itemName) => {
        if (!wardrobeNames.has(itemName.toLowerCase())) {
          allSuggestedItems.add(itemName);
        }
      });
    });
    missingItems = Array.from(allSuggestedItems)
      .slice(0, 4)
      .map((name, index): MissingItem => {
        const priority: MissingItem['priority'] = index === 0 ? 'high' : index === 1 ? 'medium' : 'low';
        return { name, category: inferCategory(name), reason: '선택한 옷장에 없어서 새로 필요한 아이템이에요.', priority };
      });
  }
  return { recommendations, aiRecommendationCount, missingItems };
}

const aiCache = new Map<string, object>();

export async function POST(request: Request) {
  let fallback: ReturnType<typeof mapAgentriaResponse> | null = null;
  try {
    const input = await request.json() as RecommendationInput;
    if (!input?.weather?.current || !input?.profile || !Array.isArray(input?.wardrobe)) {
      return Response.json({ message: '추천에 필요한 입력값이 부족해요.' }, { status: 400 });
    }

    const local = localRecommendations(input);
    fallback = mapAgentriaResponse(null, local, input.wardrobe);
    const localResult = { data: local, missingItems: fallback.missingItems, source: 'local' };
    const endpoint = process.env.AGENTRIA_API_URL;
    if (input.ai !== true || !endpoint) return Response.json(localResult);

    const db = await getDb();
    const user = await currentUser(db, request);
    if (!user) return Response.json({ message: '로그인하면 내 옷으로 AI 코디를 받을 수 있어요.' }, { status: 401 });
    // 유료 호출에는 화면이 보낸 옷이 아니라 이 사용자의 저장된 옷만 씁니다.
    const usable = new Set(input.wardrobe.filter((item) => item.selected).map((item) => item.id));
    input.wardrobe = (await listItems(db, user.id)).map((item) => ({ ...item, selected: usable.has(item.id) }));
    // 입을 수 있는 옷이 없으면 어빌리티가 코디를 만들 수 없어 필요한 옷을 바로 안내합니다.
    if (!input.wardrobe.some((item) => item.selected)) {
      return Response.json({ ...localResult, warning: '추천에 쓸 옷이 없어 오늘 날씨에 필요한 옷을 골랐어요.' });
    }

    const apiKey = process.env.AGENTRIA_API_KEY;
    if (!apiKey) throw new Error('AGENTRIA_API_KEY가 설정되지 않았습니다.');

    const key = fitKey(input.weather, input.profile, input.wardrobe);
    const cached = aiCache.get(key);
    if (cached) return Response.json(cached);
    if (!await spendAiCalls(db, user.id, 1)) {
      return Response.json({ ...localResult, warning: '오늘 준비된 AI 추천을 모두 사용했어요. 기본 추천은 계속 볼 수 있어요.' });
    }

    const agentriaInput = buildAgentriaInput(input);
    const nodeProxyUrl = process.env.AGENTRIA_NODE_PROXY_URL;
    const raw = nodeProxyUrl
      ? await runAgentriaThroughNodeProxy(nodeProxyUrl, agentriaInput)
      : await runAgentriaAbility(endpoint, apiKey, agentriaInput);
    const mapped = mapAgentriaResponse(raw, local, input.wardrobe);
    const usedFallbackCount = recommendationStrategies.length - mapped.aiRecommendationCount;
    const result = {
      data: mapped.recommendations,
      missingItems: mapped.missingItems,
      source: mapped.aiRecommendationCount > 0 ? 'agentria' : 'local-fallback',
      warning: usedFallbackCount > 0
        ? `AI 추천 ${usedFallbackCount}개를 기본 추천으로 채웠어요.`
        : undefined,
    };
    if (mapped.aiRecommendationCount > 0) {
      if (aiCache.size >= 200) aiCache.clear();
      aiCache.set(key, result);
    }
    return Response.json(result);
  } catch (error) {
    console.error('Recommendation API error', error);
    if (fallback) {
      return Response.json({
        data: fallback.recommendations,
        missingItems: fallback.missingItems,
        source: 'local-fallback',
        warning: 'AI 추천을 받지 못해 기본 추천을 보여드려요.',
      });
    }
    return Response.json({ message: '추천을 만드는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' }, { status: 502 });
  }
}

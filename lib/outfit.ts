export function inferCategory(name: string) {
  if (/신발|부츠|로퍼|스니커즈|운동화|러닝화|샌들|구두/.test(name)) return '신발';
  if (/가방|우산|모자|비니|장갑|목도리|머플러|스카프|귀마개|양말|액세서리/.test(name)) return '액세서리';
  if (/아우터|재킷|자켓|코트|패딩|가디건|바람막이|겉옷|점퍼/.test(name)) return '아우터';
  if (/하의|바지|팬츠|슬랙스|데님|스커트|레깅스/.test(name)) return '하의';
  return '상의';
}

export type Gender = 'female' | 'male';

const shops: Array<{ id: string; name: string; note: string; url: string; femaleOnly?: boolean }> = [
  { id: 'musinsa', name: '무신사', note: '캐주얼과 스트릿 브랜드', url: 'https://www.musinsa.com/search/goods?keyword=' },
  { id: 'coupang', name: '쿠팡', note: '배송이 빠른 기본템', url: 'https://www.coupang.com/np/search?q=' },
  { id: '29cm', name: '29CM', note: '감도 높은 디자이너 브랜드', url: 'https://www.29cm.co.kr/store/search?keyword=' },
  { id: 'zigzag', name: '지그재그', note: '여성 쇼핑몰 모아 보기', url: 'https://zigzag.kr/search?keyword=', femaleOnly: true },
];

export function shopLinks(query: string, gender: Gender) {
  return shops
    .filter((shop) => !shop.femaleOnly || gender === 'female')
    .map((shop) => ({ id: shop.id, name: shop.name, note: shop.note, href: shop.url + encodeURIComponent(query.trim()) }));
}

const genderLabel = (gender: Gender) => (gender === 'female' ? '여성' : '남성');

export function styleQuery(gender: Gender, style: string, category: string, apparentTemperature: number) {
  const season = apparentTemperature <= 8 ? '겨울' : apparentTemperature >= 24 ? '여름' : '';
  return [genderLabel(gender), season, style, category].filter(Boolean).join(' ');
}

export function itemQuery(gender: Gender, name: string) {
  const core = name.replace(/\([^)]*\)/g, '').split(/ 또는 |\//)[0].trim();
  return `${genderLabel(gender)} ${core}`;
}

export type WornEntry = { date: string; items: string[] };

export const kstDate = (daysAgo = 0) =>
  new Date(Date.now() + 9 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);

// 어제·그제 입은 상의와 하의만 쉬게 하고, 그 카테고리에 입을 옷이 남지 않으면 쉬게 하지 않습니다.
export function restingItemIds(
  items: Array<{ id: string; name: string; category: string }>,
  selectedIds: string[],
  worn: WornEntry[],
  recentDates = [kstDate(1), kstDate(2)],
) {
  const recent = new Set(worn.filter((entry) => recentDates.includes(entry.date)).flatMap((entry) => entry.items));
  return ['상의', '하의'].flatMap((category) => {
    const usable = items.filter((item) => item.category === category && selectedIds.includes(item.id));
    const resting = usable.filter((item) => recent.has(item.name));
    return resting.length < usable.length ? resting.map((item) => item.id) : [];
  });
}

type FitWeather = {
  current: { apparentTemperature: number; kind: string; precipitationProbability: number; uvLabel: string; windSpeed: number };
  officialAlert?: boolean;
};
type FitProfile = { gender: string; style: string; activity: string; sensitivity: string };

// AI 추천이 달라질 만한 조건만 묶은 키입니다. 같은 키면 저장된 결과를 다시 써서 유료 호출을 하지 않습니다.
export function fitKey(
  { current, officialAlert }: FitWeather,
  profile: FitProfile,
  wardrobe: Array<{ id: string; name: string; selected?: boolean }>,
  date = kstDate(),
) {
  return JSON.stringify([
    date,
    profile.gender, profile.style, profile.activity, profile.sensitivity,
    Math.round(current.apparentTemperature / 3), current.kind, current.precipitationProbability >= 40,
    current.uvLabel, current.windSpeed >= 8, officialAlert === true,
    // 삭제한 옷의 번호가 새 옷에 다시 쓰일 수 있어 이름도 함께 비교합니다.
    wardrobe.filter((item) => item.selected).map((item) => `${item.id}:${item.name}`).sort(),
  ]);
}

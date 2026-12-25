'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  BriefcaseBusiness,
  Check,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  LocateFixed,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shirt,
  ShoppingBag,
  Shuffle,
  Snowflake,
  Sparkles,
  Sun,
  Trash2,
  TriangleAlert,
  Umbrella,
  UserRound,
} from 'lucide-react';

import { Garment } from '@/components/garment';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { fitKey, inferCategory, itemQuery, kstDate, restingItemIds, shopLinks, styleQuery, type WornEntry } from '@/lib/outfit';

type WeatherKind = 'sun' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog';
type WeatherData = {
  location: string;
  coordinates: { latitude: number; longitude: number };
  updatedAt: string;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    precipitation: number;
    precipitationProbability: number;
    windSpeed: number;
    weatherCode: number;
    label: string;
    kind: WeatherKind;
    uvIndex: number;
    uvLabel: string;
  };
  daily: { maxTemperature: number; minTemperature: number };
  hourly: Array<{ time: string; kind: WeatherKind; label: string; temperature: number; precipitationProbability: number }>;
  weatherAlert: string;
  alertFlags: string[];
  officialAlert: boolean;
  source: string;
};

type Essential = { name: string; reason: string; priority: 'required' | 'recommended' };
type Recommendation = {
  combinationId: string;
  strategy: 'balanced' | 'weather_first' | 'style_first';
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
type SuggestedItem = { name: string; category: string; reason: string; priority: 'high' | 'medium' | 'low' };
type RecommendationResponse = {
  data: Recommendation[];
  missingItems?: SuggestedItem[];
  source?: 'agentria' | 'local' | 'local-fallback';
  warning?: string;
};

type WardrobeItem = {
  id: string;
  name: string;
  category: string;
  color: string;
  styleTags?: string[];
  warmthLevel?: number;
  activityTags?: string[];
  waterproof?: boolean;
  selected?: boolean;
};
type WardrobeResponse = {
  data: {
    success: boolean;
    message: string;
    wardrobeItems: WardrobeItem[];
    wardrobeCount: number;
  };
  source?: 'agentria';
  message?: string;
};
type FormSubmitEvent = { preventDefault: () => void };
type WardrobeDraft = { draftId: number; name: string; category: string; categoryTouched?: boolean };
type Gender = 'female' | 'male';
type AiResult = { key: string; result: RecommendationResponse };
type LoadOptions = { ai?: boolean; shuffle?: number; weather?: WeatherData };
type SavedPreferences = {
  gender?: Gender; style?: string; activity?: string; sensitivity?: string; location?: string;
  wardrobe?: WardrobeItem[]; excluded?: string[]; worn?: WornEntry[]; restRecentlyWorn?: boolean; aiResults?: AiResult[];
  /** 이전 버전에서 저장한 값 */
  selectedItems?: string[];
};

type ModelContext = {
  registerTool: (
    tool: {
      name: string;
      title: string;
      description: string;
      inputSchema: Record<string, unknown>;
      annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
      execute: (input: object) => Promise<unknown>;
    },
    options?: { signal?: AbortSignal },
  ) => void | Promise<void>;
};

const STORAGE_KEY = 'onul-fit-preferences';
const MAX_DRAFTS = 5;
const styles = ['미니멀', '캐주얼', '오피스', '스트릿', '페미닌', '스포티'];
const activities = ['일상', '출근', '등교', '데이트', '운동', '여행'];
const sensitivities = ['더위를 많이 탐', '보통', '추위를 많이 탐'];
const wardrobeCategories = ['상의', '하의', '아우터', '신발', '액세서리'];
const priorityLabels = { high: '추천', medium: '있으면 좋아요', low: '참고' };

const navItems = [
  { id: 'today', label: '오늘', Icon: Sun },
  { id: 'profile', label: '취향', Icon: UserRound },
  { id: 'wardrobe', label: '옷장', Icon: Shirt },
  { id: 'shop', label: '쇼핑', Icon: ShoppingBag },
];

const notify = (title: string) => { toast.add({ title }); };
const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const compact = (text: string) => text.replace(/\s/g, '').toLowerCase();

async function readJson<T>(response: Response, fallback: string) {
  const result = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(result.message || fallback);
  return result;
}

export default function Home() {
  const [weather, setWeather] = useState<WeatherData>();
  const [weatherFailed, setWeatherFailed] = useState(false);
  const [isWeatherLoading, setIsWeatherLoading] = useState(true);
  const [location, setLocation] = useState('서울');
  const [locationInput, setLocationInput] = useState('서울');
  const [gender, setGender] = useState<Gender>('female');
  const [styleChoice, setStyleChoice] = useState('미니멀');
  const [activity, setActivity] = useState('출근');
  const [sensitivity, setSensitivity] = useState('보통');
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [wardrobeReady, setWardrobeReady] = useState(false);
  const [wardrobeFailed, setWardrobeFailed] = useState(false);
  const [wardrobeSearch, setWardrobeSearch] = useState('');
  const [wardrobeCategory, setWardrobeCategory] = useState('상의');
  const [wardrobeColor, setWardrobeColor] = useState('');
  const [drafts, setDrafts] = useState<WardrobeDraft[]>([{ draftId: 1, name: '', category: '상의' }]);
  const [showAddItem, setShowAddItem] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WardrobeItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [recommendation, setRecommendation] = useState<RecommendationResponse>();
  const [recommendationFailed, setRecommendationFailed] = useState(false);
  const [variantIndex, setVariantIndex] = useState(0);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResults, setAiResults] = useState<AiResult[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [worn, setWorn] = useState<WornEntry[]>([]);
  const [restRecentlyWorn, setRestRecentlyWorn] = useState(true);
  const [shopStyle, setShopStyle] = useState<string>();
  const [shopCategory, setShopCategory] = useState('아우터');
  const [shopText, setShopText] = useState<string>();
  const [activeSection, setActiveSection] = useState('today');
  const nextDraftId = useRef(2);
  const shuffleCount = useRef(0);
  const latestRequest = useRef(0);

  const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Seoul' }).format(new Date());
  // 옷장이 비어 있으면 가진 옷과 무관하게 원하는 스타일을 고를 수 있어야 합니다.
  const ownedStyles = styles.filter((item) => wardrobe.some((owned) => owned.styleTags?.includes(item)));
  const availableStyles = ownedStyles.length > 0 ? ownedStyles : styles;
  const style = availableStyles.includes(styleChoice) ? styleChoice : availableStyles[0];
  const profile = { gender, style, activity, sensitivity };
  const selectedIds = wardrobe.filter((item) => !excluded.includes(item.id)).map((item) => item.id);
  const restingIds = restRecentlyWorn ? restingItemIds(wardrobe, selectedIds, worn) : [];
  const usableWardrobe = wardrobe.map((item) => ({ ...item, selected: selectedIds.includes(item.id) && !restingIds.includes(item.id) }));
  const usableCount = usableWardrobe.filter((item) => item.selected).length;
  const currentKey = weather ? fitKey(weather, profile, usableWardrobe) : '';
  const hasSavedAi = aiResults.some((item) => item.key === currentKey);

  const look = recommendation?.data[variantIndex] ?? recommendation?.data[0];
  const isAiLook = recommendation?.source === 'agentria';
  const missingItems = recommendation?.missingItems ?? [];
  const wornToday = Boolean(look) && worn.some((entry) => entry.date === kstDate() && entry.items.join() === look?.outfitItems.join());

  const search = compact(wardrobeSearch);
  const categoryItems = wardrobe.filter((item) => (
    search
      ? [item.name, item.category, ...(item.styleTags ?? [])].some((text) => compact(text).includes(search))
      : item.category === wardrobeCategory
  ));
  const categoryColors = Array.from(new Set(categoryItems.map((item) => item.color)));
  const visibleItems = categoryItems.filter((item) => !categoryColors.includes(wardrobeColor) || item.color === wardrobeColor);
  const filledDrafts = drafts.filter((draft) => draft.name.trim());
  const shopQuery = shopText ?? styleQuery(gender, shopStyle ?? style, shopCategory, weather?.current.apparentTemperature ?? 15);

  // ai가 true일 때만 유료 호출입니다. 같은 조건의 AI 결과가 있으면 서버에 묻지 않고 다시 보여줍니다.
  async function loadRecommendation({ ai = false, shuffle = 0, weather: nextWeather = weather }: LoadOptions = {}) {
    if (!nextWeather) return undefined;
    const key = fitKey(nextWeather, profile, usableWardrobe);
    // 조건을 연달아 바꿔도 늦게 도착한 이전 추천이 최신 추천을 덮어쓰지 않게 합니다.
    const requestId = ++latestRequest.current;
    const show = (result: RecommendationResponse) => {
      if (requestId !== latestRequest.current) return;
      setRecommendation(result);
      setRecommendationFailed(false);
      setVariantIndex(0);
    };
    const saved = shuffle ? undefined : aiResults.find((item) => item.key === key);
    if (saved) {
      show(saved.result);
      return saved.result;
    }

    if (ai) setIsAiLoading(true);
    try {
      const response = await fetch('/api/recommend/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weather: nextWeather, profile, wardrobe: usableWardrobe, refreshToken: shuffle, ai }),
      });
      const result = await readJson<RecommendationResponse>(response, '추천을 불러오지 못했어요.');
      if (result.source === 'agentria') {
        setAiResults((current) => [{ key, result }, ...current.filter((item) => item.key !== key)].slice(0, 8));
      }
      show(result);
      if (result.warning) notify(result.warning);
      return result;
    } catch (error) {
      if (requestId === latestRequest.current) setRecommendationFailed(true);
      if (ai || shuffle) notify(errorText(error, '추천을 불러오지 못했어요.'));
      return undefined;
    } finally {
      if (ai) setIsAiLoading(false);
    }
  }

  const loadRef = useRef(loadRecommendation);
  useEffect(() => { loadRef.current = loadRecommendation; });

  useEffect(() => {
    if (!weather || !wardrobeReady) return;
    shuffleCount.current = 0;
    void loadRef.current();
  }, [weather, currentKey, wardrobeReady]);

  const loadWardrobe = useCallback(async (hasSaved: boolean) => {
    try {
      const result = await readJson<WardrobeResponse>(await fetch('/api/wardrobe/'), '옷장을 불러오지 못했어요.');
      setWardrobe(result.data.wardrobeItems);
    } catch {
      if (hasSaved) notify('최근에 불러온 옷장을 보여드리고 있어요.');
      else setWardrobeFailed(true);
    }
    setWardrobeReady(true);
  }, []);

  const requestWeather = useCallback(async (query: string, coordinates?: { latitude: number; longitude: number }) => {
    setIsWeatherLoading(true);
    setWeatherFailed(false);
    try {
      const params = new URLSearchParams({ location: query });
      if (coordinates) {
        params.set('lat', String(coordinates.latitude));
        params.set('lon', String(coordinates.longitude));
      }
      const result = await readJson<WeatherData>(await fetch(`/api/weather/?${params.toString()}`), '날씨를 불러오지 못했어요.');
      setWeather(result);
      setLocation(result.location);
      setLocationInput(result.location);
      return result;
    } catch (error) {
      setWeatherFailed(true);
      notify(errorText(error, '날씨를 불러오지 못했어요.'));
      throw error;
    } finally {
      setIsWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    let saved: SavedPreferences = {};
    try {
      saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') as SavedPreferences;
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    const savedWardrobe = Array.isArray(saved.wardrobe)
      ? saved.wardrobe.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.category === 'string')
      : [];

    queueMicrotask(() => {
      if (saved.gender) setGender(saved.gender);
      if (saved.style) setStyleChoice(saved.style);
      if (saved.activity) setActivity(saved.activity);
      if (saved.sensitivity) setSensitivity(saved.sensitivity);
      if (saved.location) {
        setLocation(saved.location);
        setLocationInput(saved.location);
      }
      if (Array.isArray(saved.worn)) setWorn(saved.worn);
      if (Array.isArray(saved.aiResults)) setAiResults(saved.aiResults);
      setRestRecentlyWorn(saved.restRecentlyWorn ?? true);
      setWardrobe(savedWardrobe);
      setExcluded(saved.excluded ?? (saved.selectedItems
        ? savedWardrobe.filter((item) => !saved.selectedItems?.includes(item.id)).map((item) => item.id)
        : []));
      setWardrobeReady(savedWardrobe.length > 0);
      setStorageReady(true);
      void requestWeather(saved.location ?? '서울').catch(() => undefined);
      void loadWardrobe(savedWardrobe.length > 0);
    });
  }, [requestWeather, loadWardrobe]);

  useEffect(() => {
    if (!storageReady) return;
    const preferences: SavedPreferences = {
      gender, style: styleChoice, activity, sensitivity, location,
      wardrobe, excluded, worn, restRecentlyWorn, aiResults,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  }, [storageReady, gender, styleChoice, activity, sensitivity, location, wardrobe, excluded, worn, restRecentlyWorn, aiResults]);

  useEffect(() => {
    const context = (document as Document & { modelContext?: ModelContext }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();

    void Promise.resolve(context.registerTool({
      name: 'refresh_today_fit',
      title: '오늘핏 추천 새로 받기',
      description: '지역을 지정해 최신 날씨와 현재 사용자 취향으로 오늘의 준비물과 옷차림 추천을 갱신합니다.',
      inputSchema: {
        type: 'object',
        properties: { location: { type: 'string', description: '날씨를 확인할 한국의 도시 또는 동네 이름' } },
        required: ['location'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      async execute(input) {
        const value = input as { location?: unknown };
        if (typeof value.location !== 'string' || !value.location.trim()) throw new Error('location은 비어 있지 않은 문자열이어야 합니다.');
        const result = await requestWeather(value.location.trim());
        const recommended = await loadRef.current({ weather: result });
        return { location: result.location, temperature: result.current.temperature, recommendation: recommended?.data[0]?.headline };
      },
    }, { signal: lifecycle.signal })).catch(() => undefined);

    return () => lifecycle.abort();
  }, [requestWeather]);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.find((entry) => entry.isIntersecting);
      if (visible) setActiveSection(visible.target.id);
    }, { rootMargin: '-45% 0px -50% 0px' });
    navItems.forEach(({ id }) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, []);

  function toggleWornToday() {
    if (!look) return;
    const today = kstDate();
    const others = worn.filter((entry) => entry.date !== today && entry.date >= kstDate(7));
    setWorn(wornToday ? others : [...others, { date: today, items: look.outfitItems }]);
    notify(wornToday ? '오늘 입은 기록을 취소했어요.' : '기록했어요. 상의와 하의는 이틀 동안 추천에서 쉬어요.');
  }

  async function shareOutfit() {
    if (!look || !weather) return;
    const text = `[오늘핏] ${weather.location} ${weather.current.temperature}° · ${look.strategyLabel}\n${look.outfitItems.join(', ')}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        notify('코디를 복사했어요.');
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) notify('코디를 공유하지 못했어요.');
    }
  }

  function submitLocation(event: FormSubmitEvent) {
    event.preventDefault();
    const nextLocation = locationInput.trim();
    if (!nextLocation) notify('지역이나 도시를 입력해 주세요.');
    else void requestWeather(nextLocation).catch(() => undefined);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      notify('이 브라우저에서는 현재 위치를 사용할 수 없어요.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => void requestWeather('현재 위치', { latitude: coords.latitude, longitude: coords.longitude }).catch(() => undefined),
      () => notify('위치 권한을 확인하거나 지역을 직접 입력해 주세요.'),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  }

  function updateDraft(draftId: number, change: Partial<WardrobeDraft>) {
    setDrafts((current) => current.map((draft) => {
      if (draft.draftId !== draftId) return draft;
      const next = { ...draft, ...change };
      return next.categoryTouched ? next : { ...next, category: inferCategory(next.name) };
    }));
  }

  function addDraft() {
    const draftId = nextDraftId.current++;
    setDrafts((current) => current.length < MAX_DRAFTS ? [...current, { draftId, name: '', category: '상의' }] : current);
  }

  function closeAddForm() {
    setDrafts([{ draftId: nextDraftId.current++, name: '', category: '상의' }]);
    setShowAddItem(false);
  }

  function openAddForm() {
    setShowAddItem(true);
    document.getElementById('wardrobe')?.scrollIntoView();
  }

  async function addWardrobeItems(event: FormSubmitEvent) {
    event.preventDefault();
    const items = filledDrafts.map(({ name, category }) => ({ name: name.trim(), category }));
    // 이미 있는 옷은 AI 분석을 부르기 전에 걸러 비용을 쓰지 않습니다.
    const keys = items.map((item) => item.category + compact(item.name));
    const duplicate = items.find((item, index) => (
      keys.indexOf(keys[index]) !== index
      || wardrobe.some((owned) => owned.category + compact(owned.name) === keys[index])
    ));
    if (duplicate) {
      notify(`'${duplicate.name}'은(는) 이미 옷장에 있거나 두 번 입력했어요.`);
      return;
    }

    setIsSaving(true);
    try {
      const result = await readJson<WardrobeResponse>(await fetch('/api/wardrobe/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      }), '옷장에 저장하지 못했어요.');
      setWardrobe(result.data.wardrobeItems);
      setWardrobeCategory(items[0].category);
      closeAddForm();
      notify(result.data.message);
    } catch (error) {
      notify(errorText(error, '옷장에 저장하지 못했어요.'));
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteWardrobeItem() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const result = await readJson<WardrobeResponse>(await fetch('/api/wardrobe/', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deleteTarget.id }),
      }), '옷을 삭제하지 못했어요.');
      setWardrobe(result.data.wardrobeItems);
      setExcluded((current) => current.filter((id) => id !== deleteTarget.id));
      notify(`'${deleteTarget.name}'을(를) 옷장에서 삭제했어요.`);
      setDeleteTarget(null);
    } catch (error) {
      notify(errorText(error, '옷을 삭제하지 못했어요.'));
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <main className="onul-app" id="top">
      <header className="app-header">
        <a className="brand" href="#top" aria-label="오늘핏 홈"><span className="brand-emblem" aria-hidden="true">O</span>오늘핏</a>
        <nav className="main-nav" aria-label="주요 메뉴">
          {navItems.map(({ id, label }) => <a key={id} className={activeSection === id ? 'active' : ''} href={`#${id}`}>{label}</a>)}
        </nav>
        <form className="location-search" onSubmit={submitLocation}>
          <MapPin aria-hidden="true" />
          <Input type="search" aria-label="날씨를 확인할 지역" value={locationInput} onChange={(event) => setLocationInput(event.target.value)} placeholder="서울, 마포구" autoComplete="address-level2" />
          <button type="submit" disabled={isWeatherLoading} aria-label="이 지역 날씨 확인">{isWeatherLoading ? <RefreshCw className="spin" /> : <Search />}</button>
          <button type="button" onClick={useCurrentLocation} disabled={isWeatherLoading} aria-label="현재 위치 사용"><LocateFixed /></button>
        </form>
      </header>

      <div className="page-shell">
        <div className="page-intro">
          <p>{dateLabel}</p>
          <h1>오늘은 이렇게 입어요</h1>
        </div>

        <section className="today-grid" id="today" aria-label="오늘의 날씨와 코디">
          <article className="card weather-card" data-kind={weather?.current.kind} aria-busy={isWeatherLoading}>
            {weather ? <>
              <div className="weather-now">
                <div>
                  <p className="weather-place">{weather.location}</p>
                  <p className="temperature">{weather.current.temperature}°</p>
                  <p>{weather.current.label}</p>
                </div>
                <WeatherIcon type={weather.current.kind} />
              </div>
              <dl className="weather-metrics">
                <div><dt>체감</dt><dd>{weather.current.apparentTemperature}°</dd></div>
                <div><dt>최저 / 최고</dt><dd>{weather.daily.minTemperature}° / {weather.daily.maxTemperature}°</dd></div>
                <div><dt>비 올 확률</dt><dd>{weather.current.precipitationProbability}%</dd></div>
                <div><dt>바람</dt><dd>{weather.current.windSpeed}m/s</dd></div>
                <div><dt>자외선</dt><dd>{weather.current.uvLabel}</dd></div>
              </dl>
              {weather.weatherAlert && <output className="weather-alert"><TriangleAlert aria-hidden="true" />{weather.weatherAlert}</output>}
              <ol className="hourly" aria-label="시간대별 날씨">
                {weather.hourly.map((item) => <li key={`${item.time}-${item.temperature}`}><span>{item.time}</span><WeatherIcon type={item.kind} /><strong>{item.temperature}°</strong><span>{item.precipitationProbability}%</span></li>)}
              </ol>
              <p className="weather-source">{weather.updatedAt} 기준, {weather.source}</p>
            </> : weatherFailed ? <Retry text="날씨를 불러오지 못했어요" onRetry={() => void requestWeather(locationInput).catch(() => undefined)} /> : <Loading label="날씨를 불러오는 중" rows={3} />}
          </article>

          <article className="card outfit-card" id="outfit" aria-busy={isAiLoading}>
            {look ? <>
              <div className="card-heading">
                <h2>오늘의 코디</h2>
                <span className={isAiLook ? 'source-badge ai' : 'source-badge'}>{isAiLook ? <><Sparkles aria-hidden="true" />AI 추천</> : '기본 추천'}</span>
              </div>
              <fieldset className="segments" aria-label="추천 기준">
                {recommendation?.data.map((item, index) => <button key={item.combinationId} type="button" aria-pressed={item === look} onClick={() => setVariantIndex(index)}>{item.strategyLabel}</button>)}
              </fieldset>
              <ul className="look" aria-live="polite">
                {look.outfitItems.map((name) => {
                  const owned = wardrobe.find((item) => item.name === name);
                  const category = owned?.category ?? inferCategory(name);
                  return <li key={name} className={owned ? '' : 'not-owned'}><span className="look-stage"><Garment name={name} category={category} color={owned?.color} /></span><strong>{name}</strong><small>{owned ? category : `${category}, 옷장에 없음`}</small></li>;
                })}
              </ul>
              <div className="look-reason">
                {!isAiLook && <strong>{look.headline}</strong>}
                <p>{look.description}</p>
                {look.missingCategories.length > 0 && <p>{look.missingCategories.join(', ')}를 옷장에 추가하면 코디를 완성할 수 있어요.</p>}
              </div>
              {wardrobeFailed ? null : wardrobe.length === 0 ? (
                <div className="ai-row"><Button className="primary" onClick={openAddForm}><Plus /> 내 옷 등록하기</Button><small>옷을 등록하면 가진 옷으로 코디해 드려요.</small></div>
              ) : !isAiLook && (
                <div className="ai-row">
                  <Button className="primary" onClick={() => void loadRecommendation({ ai: true })} disabled={isAiLoading || usableCount === 0}>
                    {isAiLoading ? <><RefreshCw className="spin" /> AI가 옷장을 살펴보는 중</> : <><Sparkles /> {hasSavedAi ? 'AI 코디 다시 보기' : 'AI 코디 받기'}</>}
                  </Button>
                  <small>{usableCount === 0 ? '옷장에서 추천에 쓸 옷을 골라 주세요.' : isAiLoading ? '10초쯤 걸려요. 다른 화면을 봐도 괜찮아요.' : `내 옷 ${usableCount}벌을 보고 세 가지로 골라드려요.`}</small>
                </div>
              )}
              <div className="look-actions">
                <Button variant="outline" aria-pressed={wornToday} onClick={toggleWornToday}><Check /> {wornToday ? '오늘 입었어요' : '오늘 입기'}</Button>
                <Button variant="outline" onClick={() => void loadRecommendation({ shuffle: ++shuffleCount.current })} disabled={isAiLoading}><Shuffle /> 다른 조합</Button>
                <Button variant="outline" onClick={() => void shareOutfit()}><Share2 /> 공유</Button>
              </div>
            </> : recommendationFailed || weatherFailed ? <Retry text="코디를 준비하지 못했어요" onRetry={() => void (weather ? loadRecommendation() : requestWeather(locationInput).catch(() => undefined))} /> : <Loading label="코디를 고르는 중" rows={5} />}
          </article>

          <article className="card prep-card">
            <h2>챙길 것</h2>
            {look ? <>
              <ul>
                {look.essentials.map((item) => <li key={item.name} className={item.priority}><span className="prep-icon"><EssentialIcon name={item.name} /></span><strong>{item.name}</strong>{item.reason && <small>{item.reason}</small>}</li>)}
              </ul>
              <p>{look.notice}</p>
            </> : <Loading label="준비물을 확인하는 중" rows={2} />}
          </article>
        </section>

        {missingItems.length > 0 && <section className="card missing-card">
          <h2>옷장에 있으면 좋은 옷</h2>
          <ul>
            {missingItems.map((item) => <li key={item.name}>
              <span className="look-stage"><Garment name={item.name} category={item.category} /></span>
              <div><strong>{item.name}</strong><small>{priorityLabels[item.priority]}</small><p>{item.reason}</p><ShopLinks query={itemQuery(gender, item.name)} gender={gender} /></div>
            </li>)}
          </ul>
        </section>}

        <section className="card profile-card" id="profile">
          <div className="card-heading"><div><h2>내 취향</h2><p>바꾸면 위의 코디에 바로 반영돼요.</p></div><a href="#today">코디 보기</a></div>
          <div className="choice-grid">
            <Choices label="스타일" value={style} options={availableStyles} onChange={setStyleChoice} hint={ownedStyles.length > 0 ? '옷장에 있는 스타일만 보여요.' : undefined} />
            <Choices label="외출 목적" value={activity} options={activities} onChange={setActivity} />
            <Choices label="추위 민감도" value={sensitivity} options={sensitivities} onChange={setSensitivity} />
            <Choices label="성별" value={gender === 'female' ? '여성' : '남성'} options={['여성', '남성']} onChange={(value) => setGender(value === '여성' ? 'female' : 'male')} />
          </div>
        </section>

        <section className="card wardrobe-card" id="wardrobe">
          <div className="card-heading">
            <div><h2>내 옷장</h2>{!wardrobeFailed && <p>{wardrobe.length}벌 중 {usableCount}벌을 추천에 써요.{restingIds.length > 0 && ` ${restingIds.length}벌은 최근에 입어서 쉬는 중이에요.`}</p>}</div>
            {!showAddItem && !wardrobeFailed && <Button className="primary" onClick={() => setShowAddItem(true)}><Plus /> 옷 추가</Button>}
          </div>

          {showAddItem && <form className="add-form" onSubmit={addWardrobeItems}>
            <p>옷 이름을 적으면 색과 두께, 스타일을 AI가 채워드려요. 한 번에 {MAX_DRAFTS}벌까지 추가할 수 있어요.</p>
            {drafts.map((draft, index) => <div className="add-row" key={draft.draftId}>
              <Input value={draft.name} maxLength={80} disabled={isSaving} onChange={(event) => updateDraft(draft.draftId, { name: event.target.value })} placeholder="예: 검정색 두꺼운 방수 바람막이" aria-label={`${index + 1}번째 옷 이름`} />
              <NativeSelect aria-label={`${index + 1}번째 옷 종류`} value={draft.category} disabled={isSaving} onChange={(event) => updateDraft(draft.draftId, { category: event.target.value, categoryTouched: true })}>
                {wardrobeCategories.map((category) => <NativeSelectOption value={category} key={category}>{category}</NativeSelectOption>)}
              </NativeSelect>
              {drafts.length > 1 && <Button type="button" variant="ghost" size="icon" disabled={isSaving} onClick={() => setDrafts(drafts.filter((item) => item !== draft))} aria-label={`${index + 1}번째 입력 지우기`}><Trash2 /></Button>}
            </div>)}
            <div className="add-actions">
              {drafts.length < MAX_DRAFTS && <Button type="button" variant="ghost" disabled={isSaving} onClick={addDraft}><Plus /> 한 벌 더</Button>}
              <Button type="button" variant="outline" disabled={isSaving} onClick={closeAddForm}>취소</Button>
              <Button className="primary" type="submit" disabled={isSaving || filledDrafts.length === 0}>{isSaving ? <><RefreshCw className="spin" /> 저장하는 중</> : `${filledDrafts.length || ''}${filledDrafts.length ? '벌 ' : ''}저장`}</Button>
            </div>
          </form>}

          {wardrobe.length > 0 ? <>
            <div className="wardrobe-tools">
              <div className="search-field"><Search aria-hidden="true" /><Input type="search" value={wardrobeSearch} onChange={(event) => setWardrobeSearch(event.target.value)} placeholder="옷 이름이나 스타일 검색" aria-label="옷장 검색" /></div>
              <label className="check-field"><input type="checkbox" checked={restRecentlyWorn} onChange={(event) => setRestRecentlyWorn(event.target.checked)} /> 최근 입은 상·하의 쉬기</label>
              <Button variant="ghost" onClick={() => setExcluded(excluded.length > 0 ? [] : wardrobe.map((item) => item.id))}>{excluded.length > 0 ? '모두 추천에 쓰기' : '모두 제외'}</Button>
            </div>
            {!search && <fieldset className="chips" aria-label="옷 종류">
              {wardrobeCategories.map((item) => <button key={item} type="button" aria-pressed={wardrobeCategory === item} onClick={() => { setWardrobeCategory(item); setWardrobeColor(''); }}>{item} {wardrobe.filter((owned) => owned.category === item).length}</button>)}
            </fieldset>}
            {categoryColors.length > 1 && <fieldset className="swatches" aria-label="색으로 거르기">
              {categoryColors.map((color) => <button key={color} type="button" aria-pressed={wardrobeColor === color} onClick={() => setWardrobeColor(wardrobeColor === color ? '' : color)} aria-label={`${color} 색만 보기`} style={{ '--swatch': color } as CSSProperties} />)}
            </fieldset>}
            <ul className="closet">
              {visibleItems.map((item) => {
                const isOn = !excluded.includes(item.id);
                const note = !isOn ? '추천 제외' : restingIds.includes(item.id) ? '쉬는 중' : [item.styleTags?.[0], item.waterproof && '방수'].filter(Boolean).join(', ');
                return <li key={item.id}>
                  <button className="closet-item" type="button" aria-pressed={isOn} onClick={() => setExcluded((current) => isOn ? [...current, item.id] : current.filter((id) => id !== item.id))}>
                    <span className="look-stage"><Garment name={item.name} category={item.category} color={item.color} /><span className="closet-check" aria-hidden="true">{isOn && <Check />}</span></span>
                    <strong>{item.name}</strong><small>{note}</small>
                  </button>
                  <button className="closet-delete" type="button" onClick={() => setDeleteTarget(item)} aria-label={`${item.name} 삭제`}><Trash2 /></button>
                </li>;
              })}
            </ul>
            {visibleItems.length === 0 && <p className="empty">{search ? '찾는 옷이 없어요. 다른 이름으로 검색해 보세요.' : `${wardrobeCategory}가 아직 없어요. 옷 추가를 눌러 등록해 보세요.`}</p>}
          </> : wardrobeFailed ? <Retry text="옷장을 불러오지 못했어요" onRetry={() => { setWardrobeFailed(false); setWardrobeReady(false); void loadWardrobe(false); }} /> : wardrobeReady ? <p className="empty">아직 등록한 옷이 없어요. 자주 입는 옷부터 추가해 보세요.</p> : <Loading label="옷장을 불러오는 중" rows={3} />}
        </section>

        <section className="card shop-card" id="shop">
          <div className="card-heading"><div><h2>쇼핑</h2><p>스타일과 종류를 고르면 오늘 날씨에 맞는 검색어로 쇼핑몰을 열어요.</p></div></div>
          <fieldset className="chips" aria-label="쇼핑할 스타일">
            {styles.map((item) => <button key={item} type="button" aria-pressed={(shopStyle ?? style) === item} onClick={() => { setShopStyle(item); setShopText(undefined); }}>{item}</button>)}
          </fieldset>
          <fieldset className="chips" aria-label="쇼핑할 옷 종류">
            {wardrobeCategories.map((item) => <button key={item} type="button" aria-pressed={shopCategory === item} onClick={() => { setShopCategory(item); setShopText(undefined); }}>{item}</button>)}
          </fieldset>
          <div className="search-field"><Search aria-hidden="true" /><Input value={shopQuery} maxLength={80} onChange={(event) => setShopText(event.target.value)} placeholder="예: 검정 울 코트" aria-label="쇼핑 검색어" /></div>
          {shopQuery.trim() ? <ShopLinks query={shopQuery} gender={gender} /> : <p className="empty">찾고 싶은 옷을 입력해 주세요.</p>}
        </section>

        <footer className="app-footer">날씨는 기상청 단기예보를 사용해요. 특보가 있는 날에는 공식 안내를 함께 확인하세요.</footer>
      </div>

      <nav className="tab-bar" aria-label="모바일 메뉴">
        {navItems.map(({ id, label, Icon }) => <a key={id} className={activeSection === id ? 'active' : ''} href={`#${id}`}><Icon aria-hidden="true" />{label}</a>)}
      </nav>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open && !isDeleting) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>이 옷을 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription>{deleteTarget?.name}을(를) 옷장에서 지워요. 되돌릴 수 없어요. 잠시 빼두려면 옷을 눌러 추천에서 제외하세요.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>취소</AlertDialogCancel>
            <AlertDialogAction className="danger" disabled={isDeleting} onClick={() => void deleteWardrobeItem()}>{isDeleting ? '삭제하는 중' : '삭제'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function Loading({ label, rows }: { label: string; rows: number }) {
  return <output className="loading" aria-label={label}>{Array.from({ length: rows }, (_, index) => <Skeleton key={index} />)}</output>;
}

function Retry({ text, onRetry }: { text: string; onRetry: () => void }) {
  return <div className="retry"><strong>{text}</strong><Button variant="outline" onClick={onRetry}><RefreshCw /> 다시 시도</Button></div>;
}

function Choices({ label, value, options, onChange, hint }: { label: string; value: string; options: string[]; onChange: (value: string) => void; hint?: string }) {
  return (
    <div className="choices">
      <h3>{label}</h3>
      <RadioGroup className="chips" aria-label={label} value={value} onValueChange={(next) => onChange(String(next))}>
        {options.map((option) => <label key={option} data-checked={option === value}><RadioGroupItem value={option} />{option}</label>)}
      </RadioGroup>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function ShopLinks({ query, gender }: { query: string; gender: Gender }) {
  return (
    <div className="shop-links">
      {shopLinks(query, gender).map((shop) => <a key={shop.name} href={shop.href} target="_blank" rel="noopener noreferrer" aria-label={`${shop.name}에서 ${query} 검색 (새 창)`}>{shop.name}</a>)}
    </div>
  );
}

function WeatherIcon({ type }: { type: WeatherKind }) {
  if (type === 'sun') return <Sun className="weather-icon sun" aria-label="맑음" />;
  if (type === 'rain') return <CloudRain className="weather-icon rain" aria-label="비" />;
  if (type === 'snow') return <CloudSnow className="weather-icon snow" aria-label="눈" />;
  if (type === 'storm') return <CloudLightning className="weather-icon storm" aria-label="뇌우" />;
  if (type === 'fog') return <CloudFog className="weather-icon cloud" aria-label="안개" />;
  return <CloudSun className="weather-icon cloud" aria-label="흐림" />;
}

function EssentialIcon({ name }: { name: string }) {
  if (name.includes('우산')) return <Umbrella />;
  if (name.includes('물')) return <Droplets />;
  if (name.includes('선크림')) return <Sun />;
  if (name.includes('눈') || name.includes('미끄럼')) return <Snowflake />;
  if (name.includes('바람') || name.includes('겉옷') || name.includes('보온')) return <Shirt />;
  return <BriefcaseBusiness />;
}

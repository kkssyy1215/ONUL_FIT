import Image from 'next/image';

type Drawing = { outline: string; lines: string };

const sleeves = 'M8 97 22 101M112 97 98 101';
const longSleeve = 'M44 22C50 30 70 30 76 22L96 32C102 36 105 44 107 54L114 104 100 108 91 64V122H29V64L20 108 6 104 13 54C15 44 18 36 24 32Z';
const jacket = 'M46 22C52 15 68 15 74 22L95 32C101 36 104 44 106 54L112 100 98 104 90 66V116H30V66L22 104 8 100 14 54C16 44 19 36 25 32Z';

const drawings = {
  knit: { outline: longSleeve, lines: `M41 23C49 37 71 37 79 23M29 114H91M29 64 34 42M91 64 86 42${sleeves}` },
  cardigan: { outline: longSleeve, lines: `M42 23 60 58 78 23M60 58V122M29 114H91${sleeves}M64 72h.1M64 88h.1M64 104h.1` },
  tee: { outline: 'M44 22C50 30 70 30 76 22L98 32 114 62 96 71 90 60V122H30V60L24 71 6 62 22 32Z', lines: 'M41 23C49 36 71 36 79 23M9 57 27 66M111 57 93 66M30 117H90' },
  shirt: { outline: 'M46 20 60 30 74 20 96 31C102 35 105 43 107 54L113 106 99 109 90 64V120C80 125 70 122 60 125 50 122 40 125 30 120V64L21 109 7 106 13 54C15 43 18 35 24 31Z', lines: `M46 20 42 31 54 41 60 30 66 41 78 31 74 20M60 30V125M70 58H83V72L76 75 70 72Z${sleeves}M56 50h.1M56 66h.1M56 82h.1M56 98h.1` },
  hood: { outline: 'M40 30C36 4 84 4 80 30L97 37C103 41 105 48 107 57L113 104 99 108 91 70V120H29V70L21 108 7 104 13 57C15 48 17 41 23 37Z', lines: `M48 33C44 13 76 13 72 33 67 42 53 42 48 33M60 40V120M29 112H91M38 84 45 100M82 84 75 100${sleeves}` },
  jacket: { outline: jacket, lines: `M46 22C50 33 70 33 74 22M60 30V116M30 107H90M38 82 45 97M82 82 75 97${sleeves}` },
  padding: { outline: jacket, lines: 'M46 22C50 33 70 33 74 22M60 30V116M30 50C45 55 75 55 90 50M30 66C45 71 75 71 90 66M30 82C45 87 75 87 90 82M30 98C45 103 75 103 90 98M13 60 26 64M107 60 94 64M11 78 24 82M109 78 96 82' },
  coat: { outline: 'M47 14 60 24 73 14 94 24C100 28 103 36 105 48L112 98 98 101 91 66 95 130H25L29 66 22 101 8 98 15 48C17 36 20 28 26 24Z', lines: 'M47 14 40 27 47 34 43 39 60 68 77 39 73 34 80 27 73 14M60 68V130M35 90 48 87M85 90 72 87M66 78h.1M66 94h.1M54 78h.1M54 94h.1M10 91 23 94M110 91 97 94' },
  pants: { outline: 'M36 16H84L88 40 94 128H70L61 58H59L50 128H26L32 40Z', lines: 'M35 24H85M60 24V50M42 58 38 126M78 58 82 126M36 27C38 36 38 39 33 43M84 27C82 36 82 39 87 43' },
  shorts: { outline: 'M34 16H86L98 84 66 88 61 56H59L54 88 22 84Z', lines: 'M33 24H87M60 24V48M24 78 54 82M96 78 66 82' },
  skirt: { outline: 'M40 16H80L102 114C80 122 40 122 18 114Z', lines: 'M39 25H81M50 27 40 118M60 27V120M70 27 80 118' },
  sneakers: { outline: 'M14 62C22 68 34 66 40 56 44 62 52 66 58 72 70 82 88 82 100 88 108 92 110 98 108 106H14C10 92 10 74 14 62Z', lines: 'M11 97H109M48 70 56 62M56 76 64 69M64 81 71 75M20 97C22 86 22 80 16 72' },
  loafers: { outline: 'M12 70C24 76 38 72 46 64 58 74 76 78 94 86 106 91 110 98 108 106H14C10 94 9 80 12 70Z', lines: 'M11 99H109M46 64C52 76 60 84 70 90L86 82M58 76 70 84' },
  boots: { outline: 'M30 26H66L68 72C80 80 98 82 104 92 108 98 107 106 106 112H28C30 84 30 54 30 26Z', lines: 'M28 104H107M30 35H66M50 44 46 74H62L66 60' },
  scarf: { outline: 'M42 18C52 28 68 28 78 18L88 32C82 42 74 46 68 47L74 116H48L50 47C42 46 36 42 32 32Z', lines: 'M50 47C56 50 62 50 68 47M49 104H73M52 116V125M58 116V125M64 116V125M70 116V125' },
  hat: { outline: 'M24 84C22 36 98 36 96 84V104H24Z', lines: 'M24 84H96M38 86V102M50 86V102M62 86V102M74 86V102M86 86V102' },
  gloves: { outline: 'M42 122V92C32 84 26 70 30 64 36 60 43 70 47 74V38C47 22 86 22 86 42V122Z', lines: 'M42 108H86M60 32V58M73 32V58' },
  umbrella: { outline: 'M60 16 74 84H46Z', lines: 'M60 7V16M60 16 56 84M60 16 65 84M60 84V114C60 126 45 126 45 114' },
  bag: { outline: 'M28 52H92L98 122H22Z', lines: 'M44 60V38C44 22 76 22 76 38V60' },
} satisfies Record<string, Drawing>;

const rules: Array<[RegExp, keyof typeof drawings]> = [
  [/우산/, 'umbrella'], [/머플러|목도리|스카프/, 'scarf'], [/모자|비니|캡/, 'hat'], [/장갑/, 'gloves'],
];
const categoryRules: Record<string, { rules: Array<[RegExp, keyof typeof drawings]>; fallback: keyof typeof drawings }> = {
  상의: { rules: [[/셔츠|블라우스/, 'shirt'], [/반팔|반소매|티셔츠|슬리브리스/, 'tee'], [/후드/, 'hood'], [/가디건/, 'cardigan']], fallback: 'knit' },
  하의: { rules: [[/스커트|치마/, 'skirt'], [/반바지|쇼츠/, 'shorts']], fallback: 'pants' },
  아우터: { rules: [[/패딩|다운/, 'padding'], [/코트/, 'coat'], [/가디건/, 'cardigan'], [/바람막이|후드|레인|우비|윈드/, 'hood']], fallback: 'jacket' },
  신발: { rules: [[/부츠|워커/, 'boots'], [/로퍼|구두|샌들|플랫|슬리퍼/, 'loafers']], fallback: 'sneakers' },
};

function pickDrawing(name: string, category: string): Drawing {
  // '티셔츠'가 '셔츠' 규칙에 먼저 걸리지 않게 합니다.
  const text = name.replace('티셔츠', '반팔');
  const group = categoryRules[category] ?? { rules, fallback: 'bag' as const };
  return drawings[group.rules.find(([pattern]) => pattern.test(text))?.[1] ?? group.fallback];
}

const isDark = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 110;
};

type GarmentProps = { name: string; category: string; color?: string; photo?: string };

// 내가 찍은 사진이 있으면 사진을, 없으면 이름과 저장된 색으로 그린 옷을 보여줍니다.
export function Garment({ name, category, color, photo }: GarmentProps) {
  // 로그인한 사람만 볼 수 있는 사진이라 이미지 최적화 서버를 거치지 않습니다.
  if (photo) return <Image className="garment-photo" src={photo} alt="" width={240} height={300} unoptimized />;
  const { outline, lines } = pickDrawing(name, category);
  return (
    <svg className="garment" viewBox={category === '신발' ? '0 22 120 88' : '0 0 120 136'} aria-hidden="true">
      {color ? <>
        <path d={outline} fill={color} />
        <path d={outline} fill="url(#garment-light)" stroke="rgb(42 24 32 / 30%)" />
        <path d={lines} fill="none" stroke={isDark(color) ? 'rgb(255 255 255 / 38%)' : 'rgb(42 24 32 / 34%)'} />
      </> : <path d={outline} fill="rgb(255 255 255 / 35%)" stroke="currentColor" strokeDasharray="4 4" />}
    </svg>
  );
}

// 모든 옷 그림이 함께 쓰는 명암입니다. 화면에 한 번만 넣습니다.
export function GarmentDefs() {
  return (
    <svg className="garment-defs" aria-hidden="true">
      <linearGradient id="garment-light" x1="0" y1="0" x2="1" y2=".35">
        <stop offset="0" stopColor="#fff" stopOpacity=".2" />
        <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#1a0c12" stopOpacity=".2" />
      </linearGradient>
    </svg>
  );
}

export function Hanger() {
  return (
    <svg className="hanger" viewBox="0 0 120 40" aria-hidden="true">
      <path d="M52 9C52 1 66 1 66 9 66 14 60 14 60 21L26 38M60 21 94 38" />
    </svg>
  );
}

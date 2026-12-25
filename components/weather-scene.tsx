import type { CSSProperties } from 'react';

const counts: Record<string, number> = { rain: 46, snow: 44, cloud: 3 };

// 난수 대신 순번으로 흩어 놓아야 다시 그려져도 눈과 비가 튀지 않습니다.
const spread = (index: number, step: number) => (index * step) % 1;

/** 날씨에 맞춰 무대 뒤에 깔리는 장식입니다. 정보는 옆의 글자가 전달합니다. */
export function WeatherScene({ kind }: { kind: string }) {
  if (kind === 'sun') return <div className="sky" data-kind={kind} aria-hidden="true"><span className="sun-rays" /><span className="sun-disc" /></div>;

  return <div className="sky" data-kind={kind} aria-hidden="true">
    {Array.from({ length: counts[kind] ?? 0 }, (_, index) => <i key={index} style={{
      '--x': `${spread(index + 1, 0.618) * 100}%`,
      '--y': `${spread(index + 1, 0.377) * 100}%`,
      '--phase': -spread(index + 1, 0.731),
      '--depth': 0.5 + spread(index + 1, 0.283) / 2,
    } as CSSProperties} />)}
  </div>;
}

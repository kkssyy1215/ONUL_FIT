import { Umbrella } from 'lucide-react';

const shapes: Record<string, string> = {
  상의: 'M22 10 9 17l5 13 6-3v27h24V27l6 3 5-13-13-7c-3 5-17 5-20 0Z',
  하의: 'M20 8h24l5 49H36l-4-30-4 30H15Z',
  아우터: 'M24 7 12 14 7 47l9 1 3-19v29h26V29l3 19 9-1-5-33-12-7-8 11Z M32 18v40',
  신발: 'M7 24c7 5 13 3 17-2 7 11 17 14 28 16 5 1 6 5 6 10H7Z M7 43h51',
  가방: 'M14 26h36l5 30H9Z M23 26v-6a9 9 0 0 1 18 0v6',
  목도리: 'M19 9c8 7 18 7 26 0l5 9c-5 6-9 8-12 8l2 30H29l-2-30c-5-1-9-4-13-8Z',
};

// 옷 이름과 카테고리로 실루엣을 고르고, 옷장에 저장된 실제 색으로 칠합니다.
export function Garment({ name, category, color }: { name: string; category: string; color?: string }) {
  if (name.includes('우산')) return <Umbrella className="garment" aria-hidden="true" strokeWidth={1.4} />;
  const shape = shapes[category] ?? (/머플러|목도리|스카프/.test(name) ? shapes.목도리 : shapes.가방);
  return (
    <svg className="garment" viewBox="0 0 64 64" aria-hidden="true">
      <path d={shape} fill={color ?? 'transparent'} strokeDasharray={color ? undefined : '3 3'} />
    </svg>
  );
}

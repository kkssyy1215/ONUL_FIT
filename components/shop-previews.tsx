import { ArrowUpRight, Search } from 'lucide-react';
import { Garment } from '@/components/garment';
import { inferCategory, shopLinks, type Gender } from '@/lib/outfit';

const samples: Record<string, string[]> = {
  상의: ['니트', '셔츠', '가디건'],
  하의: ['슬랙스', '스커트', '데님'],
  아우터: ['코트', '패딩', '재킷'],
  신발: ['부츠', '로퍼', '스니커즈'],
  액세서리: ['머플러', '비니', '가방'],
};
const colors: Record<string, string[]> = {
  musinsa: ['#2b2c30', '#8a8d93', '#4d5a45'],
  coupang: ['#3f5f8f', '#c9a57b', '#8c3b3b'],
  '29cm': ['#d8cfc2', '#6f665c', '#a9b0a6'],
  zigzag: ['#f0a9c4', '#b9a6dc', '#f3dfae'],
};

function Wordmark({ id, name }: { id: string; name: string }) {
  if (id === 'musinsa') return <b>MUSINSA</b>;
  if (id === 'coupang') return <b><i>c</i><i>o</i><i>u</i><i>p</i><i>a</i><i>n</i><i>g</i></b>;
  return <b>{name}</b>;
}

/** 쇼핑몰 화면이나 상품을 가져오지 않고, 열릴 곳의 분위기와 검색어만 그림으로 보여줍니다. */
export function ShopPreviews({ query, gender, category, typed }: { query: string; gender: Gender; category: string; typed: boolean }) {
  const shown = typed ? inferCategory(query) : category;
  const names = typed ? [query, query, query] : samples[shown].map((name) => (gender === 'male' && name === '스커트' ? '반바지' : name));

  return <>
    <div className="shop-cards">
      {shopLinks(query, gender).map((shop) => (
        <a key={shop.id} className="shop-card" data-shop={shop.id} href={shop.href} target="_blank" rel="noopener noreferrer" aria-label={`${shop.name}에서 ${query} 검색 (새 창)`}>
          <span className="shop-top">
            <Wordmark id={shop.id} name={shop.name} />
            <span className="shop-query"><span>{query}</span><Search aria-hidden="true" /></span>
          </span>
          <span className="shop-shelf">{names.map((name, index) => <span key={index}><Garment name={name} category={shown} color={colors[shop.id][index]} /></span>)}</span>
          <span className="shop-go"><span><strong>{shop.name}</strong><small>{shop.note}</small></span><ArrowUpRight aria-hidden="true" /></span>
        </a>
      ))}
    </div>
    <p className="shop-note">옷 그림은 예시예요. 누르면 실제 검색 결과가 새 창으로 열려요.</p>
  </>;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inferCategory, itemQuery, restingItemIds, shopLinks, styleQuery } from './outfit.ts';

test('카테고리 추정', () => {
  assert.equal(inferCategory('가벼운 재킷'), '아우터');
  assert.equal(inferCategory('스니커즈'), '신발');
  assert.equal(inferCategory('검은색 니트 모자'), '액세서리');
  assert.equal(inferCategory('보온 니트'), '상의');
});

test('쇼핑 검색어와 링크', () => {
  assert.equal(styleQuery('female', '미니멀', '아우터', -5), '여성 겨울 미니멀 아우터');
  assert.equal(itemQuery('male', '방한용 귀마개 또는 헤드밴드'), '남성 방한용 귀마개');
  assert.equal(shopLinks('a&b #1', 'male')[1].href, 'https://www.coupang.com/np/search?q=a%26b%20%231');
  assert.ok(!shopLinks('니트', 'male').some((shop) => shop.name === '지그재그'));
});

test('최근 입은 상·하의는 쉬되 마지막 한 벌은 남긴다', () => {
  const items = [
    { id: '1', name: '셔츠', category: '상의' },
    { id: '2', name: '니트', category: '상의' },
    { id: '3', name: '데님', category: '하의' },
    { id: '4', name: '코트', category: '아우터' },
  ];
  const worn = [{ date: 'D1', items: ['셔츠', '데님', '코트'] }, { date: 'D9', items: ['니트'] }];
  assert.deepEqual(restingItemIds(items, ['1', '2', '3', '4'], worn, ['D1']), ['1']);
  assert.deepEqual(restingItemIds(items, ['1', '3'], worn, ['D1']), []);
});

import { describe, expect, it } from 'vitest';
import {
  looksBlocked,
  openingHoursOf,
  parseMenuHtml,
  priceToKurus,
  visibleText,
} from '@uff/shared';
import { imageUrlAllowed } from './menu-import.service.js';
import { checkStoreUrl } from './fetch.js';

// Yemeksepeti sayfasının yapısını taklit eden örnek (2026-12'de gerçek sayfada görülen biçim)
const apollo = {
  'Vendor:abcd': {
    __typename: 'Vendor',
    name: 'Örnek Pide',
    heroImage: 'https://images.deliveryhero.io/image/fd-tr/LH/abcd-hero.jpg',
  },
  'RestaurantMenu:1': {
    __typename: 'RestaurantMenu',
    expeditionType: 'DELIVERY',
    categories: [
      { __ref: 'RestaurantMenuCategory:20' },
      { __ref: 'RestaurantMenuCategory:10' },
    ],
  },
  'RestaurantMenuCategory:10': {
    __typename: 'RestaurantMenuCategory',
    title: 'İçecekler',
    products: [{ __ref: 'RestaurantProductData:3' }],
  },
  'RestaurantMenuCategory:20': {
    __typename: 'RestaurantMenuCategory',
    title: 'Pideler',
    products: [
      { __ref: 'RestaurantProductData:1' },
      { __ref: 'RestaurantProductData:2' },
    ],
  },
  'RestaurantProductData:1': {
    __typename: 'RestaurantProductData',
    title: 'Kıymalı Pide',
    description: 'Bol &amp; lezzetli',
    image: { url: 'https://images.deliveryhero.io/image/x/1.jpg' },
    priceAttributes: { originalPrice: 250, discountedPrice: 212.5 },
    variations: [{ __ref: 'RestaurantVariationData:1' }],
  },
  'RestaurantProductData:2': {
    __typename: 'RestaurantProductData',
    title: 'Lahmacun',
    description: '',
    image: null,
    priceAttributes: { originalPrice: 90 },
    variations: [
      { __ref: 'RestaurantVariationData:2' },
      { __ref: 'RestaurantVariationData:3' },
    ],
  },
  'RestaurantVariationData:1': { price: 250 },
  'RestaurantVariationData:2': { price: 90, name: 'Normal' },
  'RestaurantVariationData:3': { price: 120.5, name: 'Büyük' },
  'RestaurantProductData:3': {
    __typename: 'RestaurantProductData',
    title: 'Ayran',
    priceAttributes: { originalPrice: 30 },
    variations: [],
  },
};
const ld = {
  '@context': 'https://schema.org',
  '@type': 'Restaurant',
  name: 'Örnek Pide',
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday'],
      opens: '00:00',
      closes: '02:00',
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday'],
      opens: '11:00',
      closes: '24:00',
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Saturday'],
      opens: '12:00',
      closes: '22:00',
    },
  ],
};
const ysHtml = `<!doctype html><html><head><title>Örnek Pide - Yemeksepeti</title>
<link rel="canonical" href="https://www.yemeksepeti.com/restaurant/abcd/ornek-pide-abcd">
<script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>
<script>window.__PROVIDER_PROPS__={"brand":"ys","user":undefined,"x":${JSON.stringify('a'.repeat(300))}};</script>
<script>window.__PROVIDER_PROPS__=Object.assign(window.__PROVIDER_PROPS__||{},{apollo:{"initialState":${JSON.stringify(apollo)}}})</script>
</body></html>`;

describe('menü içe aktarma: HTML okuma', () => {
  it('kapak fotoğrafı yoksa og:image kullanır', () => {
    const d = parseMenuHtml(
      '<html><head><meta property="og:image" content="https://images.deliveryhero.io/x/cover.jpg?a=1&amp;b=2"></head><body></body></html>',
      null,
    );
    expect(d.coverImageUrl).toBe(
      'https://images.deliveryhero.io/x/cover.jpg?a=1&b=2',
    );
  });

  it('Yemeksepeti Apollo önbelleğinden kategori sırası, boylar ve fiyatları okur', () => {
    const d = parseMenuHtml(ysHtml, null);
    expect(d.method).toBe('yemeksepeti');
    expect(d.platform).toBe('yemeksepeti');
    expect(d.sourceUrl).toBe(
      'https://www.yemeksepeti.com/restaurant/abcd/ornek-pide-abcd',
    );
    expect(d.restaurantName).toBe('Örnek Pide');
    expect(d.coverImageUrl).toBe(
      'https://images.deliveryhero.io/image/fd-tr/LH/abcd-hero.jpg',
    );
    expect(d.categories.map((c) => c.name)).toEqual(['Pideler', 'İçecekler']);
    const [pide, lahNormal, lahBuyuk] = d.categories[0]!.items;
    expect(pide).toMatchObject({
      name: 'Kıymalı Pide',
      description: 'Bol & lezzetli',
      price: 25000, // indirimsiz fiyat
      imageUrl: 'https://images.deliveryhero.io/image/x/1.jpg',
    });
    expect(lahNormal).toMatchObject({
      name: 'Lahmacun (Normal)',
      price: 9000,
      variant: 'Normal',
      description: null,
    });
    expect(lahBuyuk).toMatchObject({ name: 'Lahmacun (Büyük)', price: 12050 });
    expect(d.categories[1]!.items[0]).toMatchObject({
      name: 'Ayran',
      price: 3000,
    });
    expect(d.openingHours?.[0]).toEqual({ open: '11:00', close: '02:00' });
    expect(d.openingHours?.[2]).toBeNull();
    expect(d.openingHours?.[5]).toEqual({ open: '12:00', close: '22:00' });
  });

  it('schema.org Menu (ld+json) okur', () => {
    const menu = {
      '@type': 'Restaurant',
      name: 'Burger Evi',
      hasMenu: {
        '@type': 'Menu',
        hasMenuSection: [
          {
            name: 'Burgerler',
            hasMenuItem: [
              {
                name: 'Klasik',
                description: 'Dana köfte',
                offers: { price: '210.00' },
                image: 'https://tb-static.uber.com/a.jpg',
              },
              { name: 'Fiyatsız', offers: {} },
            ],
          },
        ],
      },
    };
    const d = parseMenuHtml(
      `<html><script type="application/ld+json">${JSON.stringify(menu)}</script></html>`,
      'https://www.ubereats.com/tr/store/burger-evi/xyz',
    );
    expect(d.method).toBe('schema');
    expect(d.platform).toBe('ubereats');
    expect(d.categories).toEqual([
      {
        name: 'Burgerler',
        items: [expect.objectContaining({ name: 'Klasik', price: 21000 })],
      },
    ]);
    expect(d.warnings[0]).toMatch(/1 üründe fiyat/);
  });

  it('genel okuma: kuruş fiyatlarını TL’ye çevirir', () => {
    const data = {
      props: {
        sections: [
          {
            title: 'Dürümler',
            items: [
              {
                title: 'Tavuk Dürüm',
                price: 15000,
                itemDescription: 'Lavaş',
                imageUrl: 'https://x.cloudfront.net/1.jpg',
              },
              { title: 'Et Dürüm', price: 22000 },
            ],
          },
        ],
      },
    };
    const d = parseMenuHtml(
      `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`,
      'https://tgoyemek.com/restoran/abc',
    );
    expect(d.method).toBe('generic');
    expect(d.platform).toBe('trendyol');
    expect(d.categories[0]).toMatchObject({ name: 'Dürümler' });
    expect(d.categories[0]!.items.map((i) => i.price)).toEqual(
      [15000, 22000].map((x) => x),
    );
    expect(d.warnings.join(' ')).toMatch(/kuruş/);
  });

  it('menü yoksa boş döner, engel sayfasını tanır', () => {
    expect(
      parseMenuHtml('<html><body>Merhaba</body></html>', null).categories,
    ).toEqual([]);
    expect(
      looksBlocked(
        '<html><title>Access to this page has been denied</title></html>',
      ),
    ).toBe(true);
    expect(looksBlocked(ysHtml)).toBe(false);
  });

  it('düz metin çıkarır', () => {
    expect(
      visibleText('<p>Pide</p><script>x=1</script><span>250 TL</span>'),
    ).toBe('Pide\n250 TL');
  });
});

describe('menü içe aktarma: yardımcılar', () => {
  it('fiyat metnini kuruşa çevirir', () => {
    expect(priceToKurus('185,50 TL')).toBe(18550);
    expect(priceToKurus('₺1.250,00')).toBe(125000);
    expect(priceToKurus('1,250.00')).toBe(125000);
    expect(priceToKurus('1.250')).toBe(125000);
    expect(priceToKurus(99.9)).toBe(9990);
    expect(priceToKurus('ücretsiz')).toBeNull();
  });

  it('gece yarısını geçen saatleri birleştirir', () => {
    const h = openingHoursOf([
      {
        dayOfWeek: 'https://schema.org/Sunday',
        opens: '10:30',
        closes: '24:00',
      },
      {
        dayOfWeek: 'https://schema.org/Sunday',
        opens: '00:00',
        closes: '03:00',
      },
    ]);
    expect(h?.[6]).toEqual({ open: '10:30', close: '03:00' });
    expect(openingHoursOf(null)).toBeNull();
  });

  it('yalnızca platform adreslerini kabul eder', () => {
    expect(
      checkStoreUrl('https://www.yemeksepeti.com/restaurant/abcd/x').hostname,
    ).toBe('www.yemeksepeti.com');
    expect(() =>
      checkStoreUrl('http://www.yemeksepeti.com/restaurant/abcd/x'),
    ).toThrow();
    expect(() => checkStoreUrl('https://evil.com/yemeksepeti.com')).toThrow();
    expect(() => checkStoreUrl('https://yemeksepeti.com.evil.com/a')).toThrow();
    expect(() => checkStoreUrl('https://www.yemeksepeti.com/')).toThrow();
  });

  it('fotoğrafı yalnızca platform sunucularından indirir', () => {
    expect(
      imageUrlAllowed('https://images.deliveryhero.io/a.jpg')?.search,
    ).toBe('?width=800&height=600');
    expect(imageUrlAllowed('https://tb-static.uber.com/a.jpg')).not.toBeNull();
    expect(imageUrlAllowed('http://images.deliveryhero.io/a.jpg')).toBeNull();
    expect(imageUrlAllowed('https://169.254.169.254/latest')).toBeNull();
    expect(imageUrlAllowed('https://localhost/a.jpg')).toBeNull();
  });
});

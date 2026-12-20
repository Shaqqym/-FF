import type {
  MenuImportDraft,
  MenuImportDraftCategory,
  MenuImportDraftItem,
  MenuImportMethod,
  MenuImportPlatform,
  OpeningHours,
} from './index.js';
import { MENU_IMPORT_HOSTS } from './menu-import.js';

/**
 * Restoran sayfasının HTML'inden menü taslağı çıkarır. Sırayla dener:
 *  1. Yemeksepeti (Delivery Hero) sayfasındaki Apollo önbelleği
 *     (window.__PROVIDER_PROPS__ ... "initialState"), 2026-12'de gerçek bir
 *     Isparta restoran sayfasında doğrulandı.
 *  2. schema.org Menu (ld+json hasMenuSection / hasMenuItem), Uber Eats vb.
 *  3. Sayfadaki her JSON içinde "ad + fiyat" taşıyan ürün listelerini arayan
 *     genel tarayıcı (Trendyol Go / Uber Eats için yedek).
 * Hiçbiri sonuç vermezse çağıran yapay zekâyla sayfa metnini dener.
 */

const MAX_ITEMS = 600;
const MAX_NAME = 80;
const MAX_DESC = 300;
const MAX_CATEGORY = 50;

type Json = unknown;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

export function platformOf(url: string | null | undefined): MenuImportPlatform {
  if (!url) return 'other';
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return 'other';
  }
  for (const [domain, platform] of Object.entries(MENU_IMPORT_HOSTS))
    if (host === domain || host.endsWith(`.${domain}`)) return platform;
  return 'other';
}

// ---------------------------------------------------------------------------
// HTML içinden JSON blokları

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1] === 'x' || e[1] === 'X'
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** <script> içerikleri (tür bilgisiyle) */
export function scriptsOf(
  html: string,
): { type: string; id: string; text: string }[] {
  const out: { type: string; id: string; text: string }[] = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1] ?? '';
    const type =
      /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase() ?? '';
    const id = /\bid\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1] ?? '';
    out.push({ type, id, text: m[2] ?? '' });
  }
  return out;
}

/** text[start] '{' ya da '[' ise dengeli kapanışın bitiş indeksini döner (dizgelere dikkat ederek). */
export function balancedEnd(text: string, start: number): number {
  const open = text[start];
  if (open !== '{' && open !== '[') return -1;
  let depth = 0;
  let inStr: string | null = null;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'") inStr = c;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Sayfalar bazen JS değeri yazar: user:undefined
    try {
      return JSON.parse(text.replace(/:\s*undefined(?=\s*[,}\]])/g, ':null'));
    } catch {
      return undefined;
    }
  }
}

/** Sayfadaki tüm ayrıştırılabilir JSON değerleri. */
export function jsonBlobsOf(
  html: string,
): { kind: 'ld' | 'data'; value: Json }[] {
  const blobs: { kind: 'ld' | 'data'; value: Json }[] = [];
  for (const s of scriptsOf(html)) {
    const text = s.text.trim();
    if (!text) continue;
    if (s.type === 'application/ld+json') {
      const v = tryJson(text) ?? tryJson(decodeEntities(text));
      if (v !== undefined) blobs.push({ kind: 'ld', value: v });
      continue;
    }
    if (s.type === 'application/json' || s.id === '__NEXT_DATA__') {
      const v = tryJson(text) ?? tryJson(decodeEntities(text));
      if (v !== undefined) {
        blobs.push({ kind: 'data', value: v });
        continue;
      }
    }
    if (s.type && !s.type.includes('javascript') && s.type !== 'module')
      continue;
    // window.X = {...}; Object.assign(..., {...}); JSON.parse("...") yok sayılır
    // Ayrıştırılamayan dış nesnede (ör. {apollo:{...}}) içeri doğru devam edilir.
    const re = /(?:=|\(|,|:)\s*(?=[{[])/g;
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = re.exec(text)) && guard++ < 2000) {
      const start = m.index + m[0].length;
      const end = balancedEnd(text, start);
      if (end < 0 || end - start < 200) {
        if (end > 0) re.lastIndex = end + 1;
        continue;
      }
      const v = tryJson(text.slice(start, end + 1));
      if (v !== undefined) {
        blobs.push({ kind: 'data', value: v });
        re.lastIndex = end + 1;
      } else re.lastIndex = start + 1;
    }
  }
  return blobs;
}

// ---------------------------------------------------------------------------
// Ortak yardımcılar

/** "185,50 TL", "₺185.50", 185.5 → kuruş */
export function priceToKurus(v: unknown): number | null {
  if (typeof v === 'number')
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    // 1.250,50 (TR) ya da 1,250.50 (EN)
    s =
      s.lastIndexOf(',') > s.lastIndexOf('.')
        ? s.replace(/\./g, '').replace(',', '.')
        : s.replace(/,/g, '');
  } else if (s.includes(',')) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

const clip = (s: string | null, max: number) =>
  s && s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;

function cleanText(s: string | null): string | null {
  if (!s) return null;
  const t = decodeEntities(s.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return t || null;
}

function makeItem(
  name: string,
  price: number,
  description: string | null,
  imageUrl: string | null,
  variant: string | null,
): MenuImportDraftItem {
  const base = cleanText(name) ?? name;
  const full = variant ? `${base} (${variant})` : base;
  return {
    name: clip(full, MAX_NAME)!,
    description: clip(cleanText(description), MAX_DESC),
    price,
    imageUrl: imageUrl && /^https?:\/\//i.test(imageUrl) ? imageUrl : null,
    variant,
  };
}

function finish(
  categories: MenuImportDraftCategory[],
  warnings: string[],
): MenuImportDraftCategory[] {
  const out: MenuImportDraftCategory[] = [];
  const byName = new Map<string, MenuImportDraftCategory>();
  let count = 0;
  for (const c of categories) {
    const name = clip(cleanText(c.name) ?? 'Diğer', MAX_CATEGORY)!;
    const key = name.toLocaleLowerCase('tr-TR');
    let cat = byName.get(key);
    if (!cat) {
      cat = { name, items: [] };
      byName.set(key, cat);
      out.push(cat);
    }
    const seen = new Set(
      cat.items.map((i) => i.name.toLocaleLowerCase('tr-TR')),
    );
    for (const item of c.items) {
      const k = item.name.toLocaleLowerCase('tr-TR');
      if (seen.has(k)) continue;
      if (count >= MAX_ITEMS) {
        warnings.push(`Menü çok uzun; ilk ${MAX_ITEMS} ürün alındı.`);
        return out.filter((x) => x.items.length);
      }
      seen.add(k);
      cat.items.push(item);
      count++;
    }
  }
  return out.filter((x) => x.items.length);
}

// ---------------------------------------------------------------------------
// 1. Yemeksepeti: Apollo normalize önbelleği

function findApolloCaches(v: Json, depth = 0, out: Obj[] = []): Obj[] {
  if (depth > 6 || !v || typeof v !== 'object') return out;
  if (isObj(v)) {
    if (Object.keys(v).some((k) => k.startsWith('RestaurantMenuCategory:'))) {
      out.push(v);
      return out;
    }
    for (const x of Object.values(v)) findApolloCaches(x, depth + 1, out);
  }
  return out;
}

export function parseYemeksepeti(
  blobs: { value: Json }[],
  warnings: string[],
): MenuImportDraftCategory[] {
  const caches = blobs.flatMap((b) => findApolloCaches(b.value));
  if (!caches.length) return [];
  const cache: Obj = Object.assign({}, ...caches);
  const deref = (r: unknown): Obj | null => {
    if (isObj(r) && typeof r.__ref === 'string') {
      const v = cache[r.__ref];
      return isObj(v) ? v : null;
    }
    return isObj(r) ? r : null;
  };

  // Kategori sırası RestaurantMenu.categories'ten; teslimat menüsü önce
  const menus = Object.entries(cache)
    .filter(([k]) => k.startsWith('RestaurantMenu:'))
    .map(([, v]) => v)
    .filter(isObj)
    .sort(
      (a, b) =>
        (a.expeditionType === 'DELIVERY' ? -1 : 0) -
        (b.expeditionType === 'DELIVERY' ? -1 : 0),
    );
  const order: Obj[] = [];
  const seen = new Set<Obj>();
  for (const m of menus)
    for (const ref of Array.isArray(m.categories) ? m.categories : []) {
      const c = deref(ref);
      if (c && !seen.has(c)) {
        seen.add(c);
        order.push(c);
      }
    }
  for (const [k, v] of Object.entries(cache))
    if (k.startsWith('RestaurantMenuCategory:') && isObj(v) && !seen.has(v)) {
      seen.add(v);
      order.push(v);
    }

  let noPrice = 0;
  const categories: MenuImportDraftCategory[] = [];
  for (const c of order) {
    const items: MenuImportDraftItem[] = [];
    for (const ref of Array.isArray(c.products) ? c.products : []) {
      const p = deref(ref);
      if (!p) continue;
      const name = str(p.title) ?? str(p.name);
      if (!name) continue;
      const description = str(p.description);
      const image =
        str(isObj(p.image) ? p.image.url : p.image) ?? str(p.imageUrl);
      const variations = (Array.isArray(p.variations) ? p.variations : [])
        .map(deref)
        .filter(isObj);
      const attr = isObj(p.priceAttributes) ? p.priceAttributes : null;
      if (variations.length > 1) {
        variations.forEach((vr, i) => {
          const price = priceToKurus(vr.price);
          if (!price) {
            noPrice++;
            return;
          }
          const vname = str(vr.name) ?? str(vr.title) ?? `Seçenek ${i + 1}`;
          items.push(makeItem(name, price, description, image, vname));
        });
        continue;
      }
      const price =
        priceToKurus(attr?.originalPrice) ??
        priceToKurus(variations[0]?.price) ??
        priceToKurus(p.price);
      if (!price) {
        noPrice++;
        continue;
      }
      items.push(makeItem(name, price, description, image, null));
    }
    categories.push({ name: str(c.title) ?? str(c.name) ?? 'Diğer', items });
  }
  if (noPrice) warnings.push(`${noPrice} üründe fiyat bulunamadı, alınmadı.`);
  return categories;
}

// ---------------------------------------------------------------------------
// 2. schema.org Menu (ld+json)

function* walk(v: Json, depth = 0): Generator<Obj> {
  if (depth > 12 || !v || typeof v !== 'object') return;
  if (Array.isArray(v)) {
    for (const x of v) yield* walk(x, depth + 1);
    return;
  }
  yield v as Obj;
  for (const x of Object.values(v)) yield* walk(x, depth + 1);
}

const asArray = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : v == null ? [] : [v];

function schemaPrice(offers: unknown): number | null {
  for (const o of asArray(offers)) {
    if (!isObj(o)) continue;
    const p = priceToKurus(o.price) ?? priceToKurus(o.lowPrice);
    if (p) return p;
  }
  return null;
}

function schemaImage(v: unknown): string | null {
  for (const x of asArray(v)) {
    if (typeof x === 'string') return x;
    if (isObj(x)) return str(x.url) ?? str(x.contentUrl);
  }
  return null;
}

export function parseSchemaMenu(
  blobs: { value: Json }[],
  warnings: string[],
): MenuImportDraftCategory[] {
  const categories: MenuImportDraftCategory[] = [];
  let noPrice = 0;
  const section = (s: Obj, fallback: string) => {
    const name = str(s.name) ?? fallback;
    const items: MenuImportDraftItem[] = [];
    for (const it of asArray(s.hasMenuItem)) {
      if (!isObj(it)) continue;
      const n = str(it.name);
      if (!n) continue;
      const price = schemaPrice(it.offers);
      if (!price) {
        noPrice++;
        continue;
      }
      items.push(
        makeItem(n, price, str(it.description), schemaImage(it.image), null),
      );
    }
    categories.push({ name, items });
    for (const sub of asArray(s.hasMenuSection))
      if (isObj(sub)) section(sub, name);
  };
  for (const b of blobs)
    for (const o of walk(b.value)) {
      const t = asArray(o['@type']);
      if (!t.includes('Menu')) continue;
      for (const s of asArray(o.hasMenuSection))
        if (isObj(s)) section(s, 'Menü');
      if (o.hasMenuItem) section(o, 'Menü');
    }
  if (noPrice) warnings.push(`${noPrice} üründe fiyat bulunamadı, alınmadı.`);
  return categories;
}

// ---------------------------------------------------------------------------
// 3. Genel: JSON içinde "ürün listesi" gibi duran diziler

const NAME_KEYS = ['title', 'name', 'productName', 'itemName', 'displayName'];
const DESC_KEYS = [
  'description',
  'itemDescription',
  'desc',
  'shortDescription',
  'subtitle',
];
const PRICE_KEYS = [
  'price',
  'sellingPrice',
  'salePrice',
  'originalPrice',
  'basePrice',
  'amount',
  'priceTagline',
  'displayPrice',
];
const IMG_KEYS = [
  'imageUrl',
  'image',
  'imageURL',
  'img',
  'photo',
  'picture',
  'thumbnail',
  'images',
];
const CAT_KEYS = ['title', 'name', 'categoryName', 'sectionName', 'header'];

function pick(o: Obj, keys: string[]): unknown {
  for (const k of keys) if (o[k] != null && o[k] !== '') return o[k];
  return undefined;
}

function genericPrice(o: Obj): { value: number; raw: 'int' | 'other' } | null {
  for (const k of PRICE_KEYS) {
    let v = o[k];
    if (isObj(v))
      v = v.amount ?? v.value ?? v.price ?? v.text ?? v.displayValue;
    if (typeof v === 'number' && v > 0)
      return { value: v, raw: Number.isInteger(v) ? 'int' : 'other' };
    if (typeof v === 'string') {
      const k2 = priceToKurus(v);
      if (k2) return { value: k2 / 100, raw: 'other' };
    }
  }
  return null;
}

function genericImage(o: Obj): string | null {
  const v = pick(o, IMG_KEYS);
  for (const x of asArray(v)) {
    if (typeof x === 'string' && /^https?:\/\//i.test(x)) return x;
    if (isObj(x)) {
      const u = str(x.url) ?? str(x.src) ?? str(x.imageUrl);
      if (u && /^https?:\/\//i.test(u)) return u;
    }
  }
  return null;
}

const productLike = (o: unknown): o is Obj =>
  isObj(o) && typeof pick(o, NAME_KEYS) === 'string' && !!genericPrice(o);

export function parseGeneric(
  blobs: { value: Json }[],
  warnings: string[],
): MenuImportDraftCategory[] {
  type Raw = {
    name: string;
    desc: string | null;
    img: string | null;
    price: number;
    int: boolean;
  };
  const groups: { name: string; items: Raw[] }[] = [];
  const used = new Set<unknown[]>();

  const visit = (v: Json, parent: Obj | null, depth: number) => {
    if (depth > 14 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      const products = v.filter(productLike);
      if (
        products.length >= 2 &&
        products.length >= v.length * 0.6 &&
        !used.has(v)
      ) {
        used.add(v);
        const cat = parent ? str(pick(parent, CAT_KEYS) as string) : null;
        groups.push({
          name: cat ?? 'Menü',
          items: products.map((p) => {
            const pr = genericPrice(p)!;
            return {
              name: String(pick(p, NAME_KEYS)),
              desc: str(pick(p, DESC_KEYS)),
              img: genericImage(p),
              price: pr.value,
              int: pr.raw === 'int',
            };
          }),
        });
        return;
      }
      for (const x of v) visit(x, parent, depth + 1);
      return;
    }
    for (const x of Object.values(v)) visit(x, v as Obj, depth + 1);
  };
  for (const b of blobs) visit(b.value, null, 0);
  if (!groups.length) return [];

  // Uber Eats gibi siteler fiyatı kuruş/cent olarak tutar: hepsi tam sayı ve
  // medyan 1000'in üstündeyse 100'e böl.
  const all = groups.flatMap((g) => g.items);
  const sorted = all.map((i) => i.price).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const cents = all.every((i) => i.int) && median >= 1000;
  if (cents)
    warnings.push(
      'Fiyatlar sayfada kuruş olarak görünüyordu, TL’ye çevrildi. Lütfen birkaçını kontrol edin.',
    );
  warnings.push(
    'Bu sayfa için genel okuma kullanıldı: kategori adlarını ve fiyatları kontrol edin.',
  );

  return groups.map((g) => ({
    name: g.name,
    items: g.items.map((i) =>
      makeItem(
        i.name,
        Math.round(cents ? i.price : i.price * 100),
        i.desc,
        i.img,
        null,
      ),
    ),
  }));
}

// ---------------------------------------------------------------------------
// Restoran bilgisi (ad, çalışma saatleri) ld+json'dan

const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const hhmm = (s: unknown): string | null => {
  const m = typeof s === 'string' ? /^(\d{1,2}):(\d{2})/.exec(s) : null;
  if (!m) return null;
  const h = Number(m[1]) % 24;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
};
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/**
 * openingHoursSpecification → ÜFF çalışma saatleri (gün başına tek aralık).
 * "00:00-03:00" + "10:30-24:00" gibi gece yarısında bölünmüş aralıklar
 * "10:30-03:00" olarak birleştirilir.
 */
export function openingHoursOf(specs: unknown): OpeningHours | null {
  const perDay: { open: string; close: string }[][] = DAYS.map(() => []);
  let any = false;
  for (const s of asArray(specs)) {
    if (!isObj(s)) continue;
    const open = hhmm(s.opens);
    const close = hhmm(s.closes);
    if (!open || !close) continue;
    for (const d of asArray(s.dayOfWeek)) {
      const name = String(d).replace(/^https?:\/\/schema\.org\//, '');
      const i = DAYS.indexOf(name);
      if (i >= 0) {
        perDay[i]!.push({ open, close });
        any = true;
      }
    }
  }
  if (!any) return null;
  return perDay.map((ranges) => {
    if (!ranges.length) return null;
    const early = ranges.find(
      (r) => r.open === '00:00' && mins(r.close) < 12 * 60,
    );
    const main = ranges
      .filter((r) => r !== early)
      .sort((a, b) => mins(a.open) - mins(b.open))[0];
    if (!main) return early ?? null;
    // Ana aralık gece yarısına kadarsa ve sabaha uzanan parça varsa birleştir
    if (
      early &&
      (main.close === '00:00' || mins(main.close) <= mins(main.open))
    )
      return { open: main.open, close: early.close };
    return main;
  });
}

function restaurantInfo(blobs: { kind: string; value: Json }[]): {
  name: string | null;
  hours: OpeningHours | null;
} {
  for (const b of blobs) {
    if (b.kind !== 'ld') continue;
    for (const o of walk(b.value)) {
      const t = asArray(o['@type']).map(String);
      if (!t.some((x) => /Restaurant|FoodEstablishment|LocalBusiness/.test(x)))
        continue;
      return {
        name: str(o.name),
        hours: openingHoursOf(o.openingHoursSpecification),
      };
    }
  }
  return { name: null, hours: null };
}

const COVER_KEYS =
  /^(hero_?(listing_?)?image(_?url)?|cover_?(image|photo|picture)(_?url)?|banner_?image(_?url)?)$/i;
const httpsUrl = (v: unknown): string | null => {
  const s = str(isObj(v) ? (v.url ?? v.src) : v);
  return s && /^https:\/\//i.test(s) ? s : null;
};

/**
 * Restoranın kapak fotoğrafı: önce sayfa verisindeki hero/cover görseli
 * (Yemeksepeti: vendor heroImage), sonra schema.org Restaurant.image,
 * en son og:image.
 */
export function coverImageOf(
  html: string,
  blobs: { kind: string; value: Json }[],
): string | null {
  for (const b of blobs) {
    if (b.kind !== 'data') continue;
    for (const o of walk(b.value))
      for (const [k, v] of Object.entries(o)) {
        if (!COVER_KEYS.test(k)) continue;
        const u = httpsUrl(Array.isArray(v) ? v[0] : v);
        if (u) return u;
      }
  }
  for (const b of blobs) {
    if (b.kind !== 'ld') continue;
    for (const o of walk(b.value)) {
      const t = asArray(o['@type']).map(String);
      if (!t.some((x) => /Restaurant|FoodEstablishment|LocalBusiness/.test(x)))
        continue;
      const u = httpsUrl(asArray(o.image)[0]);
      if (u) return u;
    }
  }
  const og =
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)/i.exec(
      html,
    )?.[1] ??
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(
      html,
    )?.[1];
  return og ? httpsUrl(decodeEntities(og)) : null;
}

function titleOf(html: string): string | null {
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return t ? cleanText(t) : null;
}

/** Bot korumasının döndürdüğü "erişim engellendi" sayfası mı */
export function looksBlocked(html: string): boolean {
  const title = (titleOf(html) ?? '').toLowerCase();
  return (
    /access (to this page )?(has been )?denied|attention required|just a moment|captcha|robot/.test(
      title,
    ) ||
    (html.length < 30_000 &&
      /px-captcha|_pxCaptcha|cf-challenge|g-recaptcha/i.test(html))
  );
}

/** Sayfanın düz metni (yapay zekâ yedeği için) */
export function visibleText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section|article|span)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

export function parseMenuHtml(
  html: string,
  sourceUrl: string | null,
): MenuImportDraft {
  const blobs = jsonBlobsOf(html);
  const info = restaurantInfo(blobs);
  const coverImageUrl = coverImageOf(html, blobs);
  const attempts: [
    MenuImportMethod,
    (b: typeof blobs, w: string[]) => MenuImportDraftCategory[],
  ][] = [
    ['yemeksepeti', parseYemeksepeti],
    ['schema', parseSchemaMenu],
    ['generic', parseGeneric],
  ];
  // Kaydedilmiş sayfada adres yoksa <link rel=canonical> / og:url'den bul
  const url =
    sourceUrl ??
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i.exec(html)?.[1] ??
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)/i.exec(
      html,
    )?.[1] ??
    null;
  for (const [method, fn] of attempts) {
    const warnings: string[] = [];
    const categories = finish(fn(blobs, warnings), warnings);
    if (categories.length)
      return {
        platform: platformOf(url),
        method,
        sourceUrl: url,
        restaurantName: info.name ?? titleOf(html),
        openingHours: info.hours,
        coverImageUrl,
        categories,
        warnings,
      };
  }
  return {
    platform: platformOf(url),
    method: 'generic',
    sourceUrl: url,
    restaurantName: info.name ?? titleOf(html),
    openingHours: info.hours,
    coverImageUrl,
    categories: [],
    warnings: [],
  };
}

export const draftItemCount = (d: { categories: MenuImportDraftCategory[] }) =>
  d.categories.reduce((n, c) => n + c.items.length, 0);

export { finish as normalizeCategories };

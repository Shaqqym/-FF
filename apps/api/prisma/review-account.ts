/**
 * App Store / Google Play incelemesi için deneme hesabı ve test restoranı.
 * Tekrar çalıştırılabilir (varsa günceller).
 *
 *   REVIEW_ACCOUNT_PASSWORD=... pnpm --filter @uff/api review:setup
 *
 * Sunucuda: Railway api servisine REVIEW_ACCOUNT_PASSWORD eklenirse API her
 * açılışta bunu çalıştırır (start.sh).
 *
 * Oluşanlar:
 * - Müşteri deneme hesabı (isTester): telefon REVIEW_ACCOUNT_PHONE
 *   (varsayılan 05559990000), şifre REVIEW_ACCOUNT_PASSWORD
 * - "ÜFF Deneme Mutfağı" (testOnly): her zaman açık, her mahalleye teslim eder,
 *   YALNIZCA test hesaplarına görünür; gerçek müşteriler görmez.
 * - Test restoranının panel hesabı: inceleme@uff.app / aynı şifre (gelen
 *   deneme siparişlerini panelden onaylamak için)
 */
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { KVKK_VERSION, LAUNCH_CITY, normalizeTrPhone } from '@uff/shared';
import { PrismaClient, UserRole } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';

const SLUG = 'uff-deneme-mutfagi';
const PANEL_EMAIL = 'inceleme@uff.app';
const PANEL_PHONE = '05559990001';
const IMAGES_DIR = fileURLToPath(new URL('./seed-images/', import.meta.url));

const password = process.env.REVIEW_ACCOUNT_PASSWORD?.trim();
if (!password || password.length < 8) {
  console.error(
    'REVIEW_ACCOUNT_PASSWORD en az 8 karakter olmalı; deneme hesabı kurulmadı.',
  );
  process.exit(1);
}
const phone =
  normalizeTrPhone(process.env.REVIEW_ACCOUNT_PHONE ?? '05559990000') ?? '';
if (!phone) {
  console.error(
    'REVIEW_ACCOUNT_PHONE geçerli bir cep telefonu değil (05XXXXXXXXX).',
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      process.env.DATABASE_URL ?? 'postgresql://uff:uff@localhost:5432/uff',
  }),
});

const TL = (lira: number) => Math.round(lira * 100);

// [kategori, ürün, açıklama, fiyat, örnek görsel (seed-images/...)]
const MENU: [
  string,
  { name: string; description: string; price: number; image: string }[],
][] = [
  [
    'Ana yemekler',
    [
      {
        name: 'Fırın Kebabı',
        description: 'Isparta usulü, pilav ile',
        price: 520,
        image: 'gul-kebap-salonu/firin-kebabi',
      },
      {
        name: 'Tavuk Şiş',
        description: 'Lavaş ve közlenmiş biber ile',
        price: 290,
        image: 'gul-kebap-salonu/tavuk-sis',
      },
      {
        name: 'Kıymalı Pide',
        description: 'Taş fırında',
        price: 220,
        image: 'lavanta-pide/kiymali-pide',
      },
      {
        name: 'Mantı',
        description: 'Yoğurtlu, tereyağlı sos ile',
        price: 240,
        image: 'sofra-ev-yemekleri/manti',
      },
    ],
  ],
  [
    'Çorbalar',
    [
      {
        name: 'Mercimek Çorbası',
        description: 'Limon ve ekmek ile',
        price: 110,
        image: 'gul-kebap-salonu/mercimek-corbasi',
      },
    ],
  ],
  [
    'Tatlı ve içecek',
    [
      {
        name: 'Fırın Sütlaç',
        description: '',
        price: 120,
        image: 'sofra-ev-yemekleri/firin-sutlac',
      },
      {
        name: 'Ayran (300 ml)',
        description: '',
        price: 35,
        image: 'gul-kebap-salonu/ayran-300-ml',
      },
    ],
  ],
];

async function image(
  restaurantId: string,
  source: string,
): Promise<string | null> {
  const file = `${IMAGES_DIR}${source}.jpg`;
  if (!existsSync(file)) return null;
  const id = `inceleme-${source.replace('/', '-')}`.slice(0, 64);
  const data = new Uint8Array(readFileSync(file));
  await prisma.image.upsert({
    where: { id },
    create: { id, restaurantId, mimeType: 'image/jpeg', data },
    update: { restaurantId, data },
  });
  return `/api/images/${id}`;
}

async function main() {
  const passwordHash = await hashPassword(password!);
  const city = await prisma.city.upsert({
    where: { slug: LAUNCH_CITY.slug },
    create: {
      plateCode: LAUNCH_CITY.plateCode,
      slug: LAUNCH_CITY.slug,
      name: LAUNCH_CITY.name,
      active: true,
    },
    update: {},
  });

  // 1) Müşteri deneme hesabı
  const customer = {
    name: 'App İnceleme',
    passwordHash,
    isTester: true,
    deletedAt: null,
    kvkkVersion: KVKK_VERSION,
    kvkkAcceptedAt: new Date(),
  };
  await prisma.user.upsert({
    where: { phone },
    create: { ...customer, phone, role: UserRole.CUSTOMER },
    update: customer,
  });

  // 2) Test restoranı (yalnızca test hesapları görür)
  const fields = {
    name: 'ÜFF Deneme Mutfağı',
    description:
      'Uygulama incelemesi için test restoranı. Gerçek sipariş hazırlanmaz.',
    cuisines: ['Kebap', 'Pide', 'Ev Yemekleri'],
    address: 'Deneme adresi, Merkez / Isparta',
    etaMinutes: 30,
    prepMinutes: 10,
    minOrderAmount: 0,
    deliveryFee: TL(20),
    isOpen: true,
    autoOpenClose: false,
    deliveryAreas: [],
    testOnly: true,
    suspendedAt: null,
    deletedAt: null,
  };
  const restaurant = await prisma.restaurant.upsert({
    where: { slug: SLUG },
    create: { ...fields, slug: SLUG, cityId: city.id },
    update: fields,
  });

  // 3) Test restoranının panel hesabı
  const owner = {
    name: 'ÜFF Deneme Mutfağı (panel)',
    role: UserRole.RESTAURANT_OWNER,
    passwordHash,
    restaurantId: restaurant.id,
  };
  const ownerUser = await prisma.user.upsert({
    where: { email: PANEL_EMAIL },
    create: { ...owner, email: PANEL_EMAIL, phone: PANEL_PHONE },
    update: owner,
    select: { id: true },
  });
  const cover = await image(restaurant.id, 'sofra-ev-yemekleri/kapak');
  await prisma.restaurant.update({
    where: { id: restaurant.id },
    data: { ownerId: ownerUser.id, imageUrl: cover },
  });

  // 4) Menü (siparişi yoksa baştan kurulur)
  const hasOrders = await prisma.order.count({
    where: { restaurantId: restaurant.id },
  });
  if (hasOrders === 0) {
    await prisma.menuItem.deleteMany({
      where: { restaurantId: restaurant.id },
    });
    await prisma.menuCategory.deleteMany({
      where: { restaurantId: restaurant.id },
    });
    for (const [ci, [category, items]] of MENU.entries()) {
      const cat = await prisma.menuCategory.create({
        data: { restaurantId: restaurant.id, name: category, sortOrder: ci },
      });
      for (const [ii, item] of items.entries()) {
        await prisma.menuItem.create({
          data: {
            restaurantId: restaurant.id,
            categoryId: cat.id,
            name: item.name,
            description: item.description || null,
            price: TL(item.price),
            sortOrder: ii,
            imageUrl: await image(restaurant.id, item.image),
          },
        });
      }
    }
  }

  console.log(
    `İnceleme hesabı hazır: telefon ${phone} (test restoranı: ${fields.name})`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}

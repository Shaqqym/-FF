/**
 * Geliştirme için örnek veri: Isparta, ilçeleri ve birkaç hayali restoran.
 * Tekrar çalıştırılabilir (aynı slug'lı kayıtları günceller).
 *   pnpm --filter @uff/api db:seed
 *
 * Her örnek restoran için panele girilebilen bir deneme hesabı da açılır:
 *   E-posta: <restoran-slug>@ornek.uff   Şifre: ornek1234
 *
 * Örnek görseller prisma/seed-images/<restoran-slug>/ altındadır
 * (kapak.jpg ve ürün adının slug'ı, ör. firin-kebabi.jpg). Restoranın
 * panelden yüklediği fotoğrafların üzerine yazılmaz.
 */
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { LAUNCH_CITY } from '@uff/shared';
import { PrismaClient, UserRole } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';
import { slugify } from '../src/auth/slug.js';

const DEMO_PASSWORD = 'ornek1234';

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      process.env.DATABASE_URL ?? 'postgresql://uff:uff@localhost:5432/uff',
  }),
});

const TL = (lira: number) => Math.round(lira * 100);

const IMAGES_DIR = fileURLToPath(new URL('./seed-images/', import.meta.url));
const SEED_IMAGE_PREFIX = '/api/images/seed-';

/** Örnek görseli veritabanına koyar, adresini döner (dosya yoksa null). */
async function seedImage(
  restaurantId: string,
  restaurantSlug: string,
  name: string,
): Promise<string | null> {
  const file = `${IMAGES_DIR}${restaurantSlug}/${name}.jpg`;
  if (!existsSync(file)) return null;
  const id = `seed-${restaurantSlug}-${name}`.slice(0, 64);
  const data = new Uint8Array(readFileSync(file));
  await prisma.image.upsert({
    where: { id },
    create: { id, restaurantId, mimeType: 'image/jpeg', data },
    update: { restaurantId, data },
  });
  return `/api/images/${id}`;
}

/** Fotoğrafı yoksa ya da hâlâ örnek görselse güncellenir */
const replaceableImage = {
  OR: [{ imageUrl: null }, { imageUrl: { startsWith: SEED_IMAGE_PREFIX } }],
};

const ISPARTA_DISTRICTS = [
  'Merkez',
  'Eğirdir',
  'Yalvaç',
  'Şarkikaraağaç',
  'Gelendost',
  'Keçiborlu',
  'Senirkent',
  'Sütçüler',
  'Gönen',
  'Uluborlu',
  'Atabey',
  'Aksu',
  'Yenişarbademli',
];

interface SeedRestaurant {
  slug: string;
  name: string;
  description: string;
  cuisines: string[];
  address: string;
  etaMinutes: number;
  minOrderAmount: number;
  deliveryFee: number;
  isOpen: boolean;
  menu: {
    category: string;
    items: { name: string; description?: string; price: number }[];
  }[];
}

// Hayali restoranlar; gerçek işletmelerle ilgisi yoktur.
const RESTAURANTS: SeedRestaurant[] = [
  {
    slug: 'gul-kebap-salonu',
    name: 'Gül Kebap Salonu',
    description: 'Odun ateşinde kebap ve Isparta usulü fırın kebabı',
    cuisines: ['Kebap', 'Izgara'],
    address: 'Mimar Sinan Cd. No:12, Merkez / Isparta',
    etaMinutes: 40,
    minOrderAmount: TL(250),
    deliveryFee: TL(35),
    isOpen: true,
    menu: [
      {
        category: 'Kebaplar',
        items: [
          {
            name: 'Fırın Kebabı',
            description: 'Isparta usulü, 1 porsiyon, pilav ile',
            price: 520,
          },
          {
            name: 'Adana Kebap',
            description: 'Acılı, lavaş ve közlenmiş biber ile',
            price: 390,
          },
          {
            name: 'Urfa Kebap',
            description: 'Acısız, lavaş ve közlenmiş biber ile',
            price: 390,
          },
          { name: 'Tavuk Şiş', price: 320 },
        ],
      },
      {
        category: 'Yan Ürünler',
        items: [
          { name: 'Mercimek Çorbası', price: 110 },
          { name: 'Çoban Salata', price: 90 },
        ],
      },
      {
        category: 'İçecekler',
        items: [
          { name: 'Ayran (300 ml)', price: 45 },
          { name: 'Şalgam (330 ml)', price: 50 },
        ],
      },
    ],
  },
  {
    slug: 'lavanta-pide',
    name: 'Lavanta Pide & Lahmacun',
    description: 'Taş fırında pide, lahmacun ve kiremitte yemekler',
    cuisines: ['Pide', 'Lahmacun'],
    address: 'Kutlubey Mh. 105. Cd. No:4, Merkez / Isparta',
    etaMinutes: 30,
    minOrderAmount: TL(150),
    deliveryFee: TL(25),
    isOpen: true,
    menu: [
      {
        category: 'Pideler',
        items: [
          { name: 'Kıymalı Pide', price: 230 },
          { name: 'Kaşarlı Pide', price: 210 },
          { name: 'Kuşbaşılı Pide', price: 290 },
          {
            name: 'Karışık Pide',
            description: 'Kıyma, kaşar, sucuk, yumurta',
            price: 310,
          },
        ],
      },
      {
        category: 'Lahmacun',
        items: [
          { name: 'Lahmacun', price: 90 },
          { name: '3 Lahmacun + Ayran', price: 280 },
        ],
      },
      {
        category: 'İçecekler',
        items: [
          { name: 'Ayran (300 ml)', price: 40 },
          { name: 'Kola (330 ml)', price: 60 },
        ],
      },
    ],
  },
  {
    slug: 'egirdir-balik-evi',
    name: 'Eğirdir Balık Evi',
    description: 'Göl balıkları ve meze',
    cuisines: ['Balık', 'Meze'],
    address: 'Yazla Mh. Sahil Yolu No:8, Eğirdir / Isparta',
    etaMinutes: 50,
    minOrderAmount: TL(300),
    deliveryFee: TL(50),
    isOpen: false,
    menu: [
      {
        category: 'Balıklar',
        items: [
          { name: 'Izgara Sudak', price: 450 },
          { name: 'Kerevit Güveç', price: 480 },
        ],
      },
      {
        category: 'Mezeler',
        items: [
          { name: 'Haydari', price: 90 },
          { name: 'Patlıcan Ezme', price: 95 },
        ],
      },
    ],
  },
  {
    slug: 'sofra-ev-yemekleri',
    name: 'Sofra Ev Yemekleri',
    description: 'Her gün değişen ev yemekleri ve tatlılar',
    cuisines: ['Ev Yemekleri', 'Tatlı'],
    address: 'Pirimehmet Mh. 1203. Sk. No:3, Merkez / Isparta',
    etaMinutes: 35,
    minOrderAmount: TL(120),
    deliveryFee: TL(20),
    isOpen: true,
    menu: [
      {
        category: 'Ana Yemekler',
        items: [
          { name: 'Kuru Fasulye + Pilav', price: 180 },
          { name: 'Etli Nohut + Pilav', price: 200 },
          { name: 'Karnıyarık', price: 220 },
          {
            name: 'Mantı',
            description: 'Yoğurt ve tereyağlı sos ile',
            price: 240,
          },
        ],
      },
      {
        category: 'Tatlılar',
        items: [
          { name: 'Fırın Sütlaç', price: 100 },
          { name: 'Kabak Tatlısı', price: 110 },
        ],
      },
    ],
  },
];

async function main() {
  const city = await prisma.city.upsert({
    where: { slug: LAUNCH_CITY.slug },
    create: {
      plateCode: LAUNCH_CITY.plateCode,
      slug: LAUNCH_CITY.slug,
      name: LAUNCH_CITY.name,
      active: true,
    },
    update: { active: true },
  });

  for (const name of ISPARTA_DISTRICTS) {
    await prisma.district.upsert({
      where: { cityId_name: { cityId: city.id, name } },
      create: { cityId: city.id, name },
      update: {},
    });
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const [ri, r] of RESTAURANTS.entries()) {
    const { menu, minOrderAmount, deliveryFee, ...fields } = r;
    const restaurant = await prisma.restaurant.upsert({
      where: { slug: r.slug },
      create: { ...fields, minOrderAmount, deliveryFee, cityId: city.id },
      update: { ...fields, minOrderAmount, deliveryFee },
    });

    // Deneme panel hesabı
    const owner = {
      name: `${r.name} (deneme)`,
      role: UserRole.RESTAURANT_OWNER,
      passwordHash,
      restaurantId: restaurant.id,
    };
    const ownerUser = await prisma.user.upsert({
      where: { email: `${r.slug}@ornek.uff` },
      create: {
        ...owner,
        email: `${r.slug}@ornek.uff`,
        phone: `0555000${String(ri + 1).padStart(4, '0')}`,
      },
      update: owner,
      select: { id: true },
    });
    await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: { ownerId: ownerUser.id },
    });

    // Örnek görseller (kapak + ürünler, menü kurulduktan sonra)
    const coverUrl = await seedImage(restaurant.id, r.slug, 'kapak');
    if (coverUrl)
      await prisma.restaurant.updateMany({
        where: { id: restaurant.id, ...replaceableImage },
        data: { imageUrl: coverUrl },
      });

    // Menüyü baştan kur. Siparişi olan restoranın menüsüne dokunulmaz.
    const hasOrders = await prisma.order.count({
      where: { restaurantId: restaurant.id },
    });
    if (hasOrders === 0) {
      await rebuildMenu(restaurant.id, menu);
    }

    for (const item of menu.flatMap((c) => c.items)) {
      const url = await seedImage(restaurant.id, r.slug, slugify(item.name));
      if (!url) {
        console.warn(`Görsel yok: ${r.slug}/${slugify(item.name)}.jpg`);
        continue;
      }
      await prisma.menuItem.updateMany({
        where: {
          restaurantId: restaurant.id,
          name: item.name,
          archivedAt: null,
          ...replaceableImage,
        },
        data: { imageUrl: url },
      });
    }
  }

  console.log(
    `Örnek veri hazır: ${RESTAURANTS.length} restoran (${city.name})`,
  );
  console.log(
    `Panel deneme girişi: <restoran-slug>@ornek.uff / ${DEMO_PASSWORD} (ör. ${RESTAURANTS[0]!.slug}@ornek.uff)`,
  );
}

async function rebuildMenu(restaurantId: string, menu: SeedRestaurant['menu']) {
  await prisma.menuItem.deleteMany({
    where: { restaurantId },
  });
  await prisma.menuCategory.deleteMany({
    where: { restaurantId },
  });
  for (const [ci, cat] of menu.entries()) {
    await prisma.menuCategory.create({
      data: {
        restaurantId,
        name: cat.category,
        sortOrder: ci,
        items: {
          create: cat.items.map((item, ii) => ({
            restaurantId,
            name: item.name,
            description: item.description,
            price: TL(item.price),
            sortOrder: ii,
          })),
        },
      },
    });
  }
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}

/**
 * Geliştirme için örnek veri: Isparta, ilçeleri ve birkaç hayali restoran.
 * Tekrar çalıştırılabilir (aynı slug'lı kayıtları günceller).
 *   pnpm --filter @uff/api db:seed
 *
 * Her örnek restoran için panele girilebilen bir deneme hesabı da açılır:
 *   E-posta: <restoran-slug>@ornek.uff   Şifre: ornek1234
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { LAUNCH_CITY } from '@uff/shared';
import { PrismaClient, UserRole } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';

const DEMO_PASSWORD = 'ornek1234';

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      process.env.DATABASE_URL ?? 'postgresql://uff:uff@localhost:5432/uff',
  }),
});

const TL = (lira: number) => Math.round(lira * 100);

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
    await prisma.user.upsert({
      where: { email: `${r.slug}@ornek.uff` },
      create: {
        ...owner,
        email: `${r.slug}@ornek.uff`,
        phone: `0555000${String(ri + 1).padStart(4, '0')}`,
      },
      update: owner,
    });

    // Menüyü baştan kur. Siparişi olan restoranın menüsüne dokunulmaz.
    const hasOrders = await prisma.order.count({
      where: { restaurantId: restaurant.id },
    });
    if (hasOrders > 0) continue;
    await prisma.menuItem.deleteMany({
      where: { restaurantId: restaurant.id },
    });
    await prisma.menuCategory.deleteMany({
      where: { restaurantId: restaurant.id },
    });
    for (const [ci, cat] of menu.entries()) {
      await prisma.menuCategory.create({
        data: {
          restaurantId: restaurant.id,
          name: cat.category,
          sortOrder: ci,
          items: {
            create: cat.items.map((item, ii) => ({
              restaurantId: restaurant.id,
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

  console.log(
    `Örnek veri hazır: ${RESTAURANTS.length} restoran (${city.name})`,
  );
  console.log(
    `Panel deneme girişi: <restoran-slug>@ornek.uff / ${DEMO_PASSWORD} (ör. ${RESTAURANTS[0]!.slug}@ornek.uff)`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}

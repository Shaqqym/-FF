// Müşteri web sitesini tamamlar: `expo export --platform web` çıktısına (dist/)
// yasal sayfaları düz HTML olarak ekler, index.html'e Türkçe başlık/açıklama koyar.
// Kullanım (apps/customer içinde): node web/build-site.mjs [dist]
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANY_INFO, LEGAL_ALIASES, LEGAL_PAGES, companyFields } from '@uff/shared';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(appDir, process.argv[2] ?? 'dist');
const rawSiteUrl = (process.env.SITE_URL ?? '').replace(/\/$/, '');
// "https://" gibi boş adresler (alan adı henüz verilmemiş) yok sayılır
const SITE_URL = /^https?:\/\/[^/]+\.[^/]+/.test(rawSiteUrl) ? rawSiteUrl : '';

const TITLE = 'ÜFF · Isparta online yemek siparişi';
const DESCRIPTION =
  'Isparta restoranlarının menülerini ve fiyatlarını gör, sepetini oluştur, siparişini ver ve anlık takip et.';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

// Metindeki "/hesap-silme" gibi site içi adresleri bağlantıya çevirir
const slugs = new Set(LEGAL_PAGES.map((p) => p.slug));
const linkify = (html) =>
  html.replace(/(^|\s)\/([a-z-]+)/g, (m, pre, slug) => (slugs.has(slug) ? `${pre}<a href="/${slug}">/${slug}</a>` : m));

copyFileSync(join(appDir, 'assets/logo.png'), join(dist, 'logo.png'));
// iyzico'nun resmi logo bandı (iyzico ile Öde, Mastercard, Visa, Amex, Troy)
copyFileSync(join(appDir, 'assets/payment/iyzico-logo-band.png'), join(dist, 'iyzico-logo-band.png'));

// 1) Uygulama sayfası (index.html): dil, başlık, açıklama
let index = readFileSync(join(dist, 'index.html'), 'utf8');
index = index
  .replace(/<html[^>]*>/, '<html lang="tr">')
  .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(TITLE)}</title>`)
  .replace('</head>', `<meta name="description" content="${esc(DESCRIPTION)}" /></head>`);
// JavaScript kapalıyken (ve arama motorları için) yasal bağlantılar görünsün
const noscriptLinks = LEGAL_PAGES.map((p) => `<a href="/${p.slug}">${esc(p.linkLabel)}</a>`).join(' · ');
const companyText = companyFields()
  .filter(([k]) => k !== 'Marka' && k !== 'Web sitesi')
  .map(([k, v]) => `${esc(k)}: ${esc(v)}`)
  .join(' · ');
index = index.replace(
  /<noscript>[\s\S]*?<\/noscript>/,
  `<noscript>ÜFF'ü kullanmak için JavaScript'i açın. ${noscriptLinks}` +
    `<p>Güvenli ödeme: kapıda nakit, kapıda kart ve iyzico ile online kart (Visa, MasterCard, Troy) · SSL ile korunur</p>` +
    `<img src="/iyzico-logo-band.png" width="429" height="32" alt="iyzico ile Öde, Mastercard, Visa, American Express, Troy" />` +
    `<p>© ${new Date().getFullYear()} ${esc(COMPANY_INFO.brand)} · ${companyText}</p></noscript>`,
);
writeFileSync(join(dist, 'index.html'), index);

// 2) Yasal sayfalar: /<slug>  (dist/<slug>.html)
const footer = `
<footer>
  <nav>${LEGAL_PAGES.map((p) => `<a href="/${p.slug}">${esc(p.linkLabel)}</a>`).join('')}</nav>
  <p class="muted">Güvenli ödeme: kapıda nakit, kapıda kart ve iyzico ile online kart · SSL ile korunur</p>
  <img class="band" src="/iyzico-logo-band.png" width="429" height="32" alt="iyzico ile Öde, Mastercard, Visa, American Express, Troy" />
  <p class="muted">© ${new Date().getFullYear()} ${esc(COMPANY_INFO.brand)} · ${companyFields().filter(([k]) => k !== 'Marka' && k !== 'Web sitesi').map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ')}</p>
</footer>`;

const css = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f7f7f7;color:#171717;line-height:1.6}
.wrap{max-width:900px;margin:0 auto;padding:16px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0 16px}
header img{height:48px}
.cta{background:#7a1c2c;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:12px}
main{background:#fff;border:1px solid #ececec;border-radius:14px;padding:20px 24px}
h1{font-size:26px;margin:0 0 8px}h2{font-size:18px;margin:24px 0 6px}
p{margin:0 0 8px;white-space:pre-line}.muted{color:#6b6b6b;font-size:13px}
.draft{background:#fff6e5;border:1px solid #f5c26b;border-radius:10px;padding:8px 12px;font-size:14px}
footer{margin-top:24px;padding-top:16px;border-top:1px solid #ececec}
footer nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:12px}
footer nav a{color:#7a1c2c;font-weight:600;text-decoration:none}
.band{display:block;max-width:100%;height:auto;margin:6px 0 12px}`;

for (const page of LEGAL_PAGES) {
  const html = `<!DOCTYPE html>
<html lang="tr"><head>
<meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(page.title)} · ÜFF</title>
<meta name="description" content="${esc(`ÜFF ${page.title}`)}" />
<link rel="icon" href="/favicon.ico" />
<style>${css}</style>
</head><body><div class="wrap">
<header><a href="/"><img src="/logo.png" alt="ÜFF" /></a><a class="cta" href="/">Sipariş ver</a></header>
<main>
<h1>${esc(page.title)}</h1>
${page.draftNotice ? `<p class="draft">${esc(page.draftNotice)}</p>` : ''}
${page.sections.map((s) => `<h2>${esc(s.heading)}</h2>\n<p>${linkify(esc(s.body))}</p>`).join('\n')}
</main>
${footer}
</div></body></html>
`;
  writeFileSync(join(dist, `${page.slug}.html`), html);
}
// Kısa adresler (ör. /gizlilik): aynı sayfanın kopyası
for (const [alias, slug] of Object.entries(LEGAL_ALIASES)) {
  copyFileSync(join(dist, `${slug}.html`), join(dist, `${alias}.html`));
}

// 3) Arama motorları
writeFileSync(
  join(dist, 'robots.txt'),
  `User-agent: *\nAllow: /\n${SITE_URL ? `Sitemap: ${SITE_URL}/sitemap.xml\n` : ''}`,
);
if (SITE_URL) {
  const urls = ['/', ...LEGAL_PAGES.map((p) => `/${p.slug}`)];
  writeFileSync(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`)
      .join('\n')}\n</urlset>\n`,
  );
}

console.log(`Web sitesi hazır: ${dist} (${LEGAL_PAGES.length} yasal sayfa)`);

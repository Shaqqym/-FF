# ÜFF Entegrasyon API'si (v1)

Bu belge sipariş birleştirici, adisyon ve POS programları içindir. Bu programlar
ÜFF siparişlerini Yemeksepeti, Getir, Trendyol Yemek ve Migros Yemek siparişlerinin
yanında aynı ekranda gösterebilir. ÜFF, Isparta'da çalışan bir yemek sipariş
platformudur.

- **Temel adres:** `https://api.uffle.com.tr/api/integration/v1`
- **Biçim:** JSON, UTF-8. Tarihler ISO 8601 (UTC). **Tüm tutarlar kuruştur** (tam sayı, `12550` = 125,50 TL).
- **Kimlik doğrulama:** Her restoranın kendi API anahtarı vardır. Bir anahtar tek bir restorana bağlıdır.

## 1. Bağlantı nasıl kurulur

1. Restoran, ÜFF'LETEN restoran panelinde **Entegrasyonlar** sayfasını açar ve
   "Yeni program bağla" ile anahtar oluşturur (panel şifresi istenir).
2. Panel üç bilgi gösterir: **API adresi**, **API anahtarı** (`uff_live_…`) ve
   **webhook imza anahtarı** (`whsec_…`). Bu bilgiler yalnızca bir kez gösterilir.
   Restoran bunları programın destek ekibine iletir.
3. Program bir webhook adresi verirse restoran bunu panele girer. Yeni siparişler
   o adrese anında gönderilir. Webhook kullanılmazsa program `GET /events` ile
   düzenli olarak sorgular.
4. Restoran istediği an anahtarı silebilir. Silinen anahtarla gelen isteklere `401` döner.

Her istekte anahtar şu başlıklardan biriyle gönderilir:

```
X-Api-Key: uff_live_xxxxxxxxxxxxxxxxxxxxxxxx
Authorization: Bearer uff_live_xxxxxxxxxxxxxxxxxxxxxxxx
```

## 2. Sipariş durumları

| Durum | Anlamı | Program ne yapabilir |
|---|---|---|
| `PENDING` | Yeni, onay bekliyor | `PREPARING` (onayla) ya da `REJECTED` (reddet) |
| `ACCEPTED` | Onaylandı (eski akış) | `PREPARING` ya da `CANCELLED` |
| `PREPARING` | Hazırlanıyor | `ON_THE_WAY` (kurye ile) ya da `CANCELLED` |
| `ON_THE_WAY` | Yolda | `DELIVERED` |
| `DELIVERED` | Teslim edildi | Son durum |
| `CANCELLED` | İptal (restoran ya da müşteri) | Son durum |
| `REJECTED` | Restoran reddetti | Son durum |

Online ödemesi henüz alınmamış siparişler programa hiç gönderilmez. Sipariş,
ödeme alındıktan sonra `order.created` olarak gelir.

## 3. Sipariş nesnesi (`IntegrationOrder`)

```json
{
  "id": "cmj0x…",
  "code": "K7M2QX",
  "platform": "UFF",
  "status": "PENDING",
  "createdAt": "2026-12-18T11:02:00.000Z",
  "updatedAt": "2026-12-18T11:02:00.000Z",
  "acceptedAt": null,
  "onTheWayAt": null,
  "deliveredAt": null,
  "cancelledAt": null,
  "prepMinutes": 15,
  "etaMinutes": 35,
  "customer": {
    "name": "Ayşe Y.",
    "phone": "05321234567",
    "address": "Fatih Mah. 102. Cad. No:5 D:3, Merkez",
    "area": "Fatih Mah."
  },
  "note": "Zili çalmayın",
  "courier": null,
  "items": [
    { "id": "…", "menuItemId": "…", "name": "Adana Dürüm", "quantity": 2, "unitPrice": 18000, "total": 36000 }
  ],
  "payment": {
    "method": "CASH_ON_DELIVERY",
    "status": "NONE",
    "paidOnline": false,
    "collectOnDelivery": 37500,
    "refundedAt": null
  },
  "amounts": {
    "subtotal": 36000,
    "deliveryFee": 1500,
    "campaignDiscount": 0,
    "campaignTitle": null,
    "platformDiscount": 0,
    "total": 37500,
    "restaurantRevenue": 37500,
    "commissionPercent": 10,
    "commission": 3600,
    "restaurantNet": 33900
  }
}
```

- `payment.method`: `ONLINE_CARD` (uygulamada kartla ödendi), `CASH_ON_DELIVERY` (kapıda nakit), `CARD_ON_DELIVERY` (kapıda kart).
- `payment.status`: `NONE` (kapıda ödeme), `PAID`, `REFUND_PENDING` (müşteri iade yöntemini seçiyor), `REFUNDED` (karta iade edildi), `WALLET_REFUNDED` (ÜFF Cüzdan'a iade edildi), `REFUND_FAILED`.
- `payment.collectOnDelivery`: Kuryenin kapıda alacağı tutar. Online ödemede ve iptal edilen siparişte 0'dır.
- `amounts.platformDiscount`: Müşterinin ÜFFpara ile ödediği kısım. Bunu ÜFF karşılar ve restorana öder.
- `amounts.commission`: ÜFF komisyonu. Ürün tutarı üzerinden hesaplanır, teslimat ücreti hariçtir. İptal ya da ret edilen siparişte 0'dır.
- `customer.phone`: Restoran bu anahtar için telefon paylaşımını açmadıysa `null` gelir (bkz. bölüm 7).

## 4. Uçlar

### `GET /restaurant`
Restoran bilgisi: `{ id, name, isOpen, prepMinutes, etaMinutes, busyExtraMinutes }`.

### `POST /restaurant/open`
Restoranı sipariş almaya açar ya da kapatır. Gövde: `{ "isOpen": false }`.

### `GET /orders`
- `?status=active` (varsayılan): Süren siparişler (`PENDING`, `ACCEPTED`, `PREPARING`, `ON_THE_WAY`).
- `?status=all&from=…&to=…`: Verilen aralıkta verilen tüm siparişler. Aralık en fazla 31 gündür. `from` verilmezse son 24 saat alınır.

En fazla 500 sipariş döner, eskiden yeniye sıralıdır.

### `GET /orders/{id}`
Tek sipariş.

### `POST /orders/{id}/status`
Restoran panelindeki butonlarla aynı kuralları uygular.

```json
{ "status": "PREPARING" }
{ "status": "ON_THE_WAY", "courier": { "name": "Mehmet", "phone": "05320000000" } }
{ "status": "DELIVERED" }
{ "status": "REJECTED" }
{ "status": "CANCELLED" }
```

Güncel siparişi döner. Geçersiz geçişte `400`, başka biri aynı anda güncellediyse
`409` döner. Online ödenmiş sipariş iptal ya da ret edilirse iade ÜFF tarafından
otomatik başlatılır. İadenin durumu `order.refund_updated` olayıyla bildirilir.

### `GET /events?after=0&limit=100`
Olay listesi, eskiden yeniye sıralıdır. Program son okuduğu olay numarasını saklar
ve bir sonraki istekte `after` olarak gönderir:

```json
{
  "events": [
    { "id": 41, "type": "order.created", "createdAt": "…", "orderId": "…", "order": { … } }
  ],
  "nextAfter": 41,
  "hasMore": false
}
```

`limit` en fazla 200 olabilir. Olaylar 30 gün saklanır. Olaydaki `order` her zaman
siparişin **güncel** hâlidir.

### `GET /earnings?period=day|week|month&date=YYYY-MM-DD`
Seçilen dönemde **teslim edilen** siparişlerden hesaplanan kazanç. Dönemler Türkiye
saatine göredir ve hafta pazartesi başlar.

```json
{
  "period": "day", "startDate": "2026-12-18", "endDate": "2026-12-18",
  "deliveredCount": 24, "cancelledCount": 1, "rejectedCount": 0,
  "revenue": 912000, "subtotal": 880000, "deliveryFee": 36000,
  "campaignDiscount": 8000, "platformDiscount": 4000,
  "commission": 88000, "net": 824000,
  "paidViaUff": 512000, "collectedOnDelivery": 400000,
  "refundedCount": 1, "refundedTotal": 25000
}
```

- `revenue` = müşterinin ödediği + ÜFFpara kısmı. `net` = `revenue` − `commission`.
- `paidViaUff`: Online ödemeler ve ÜFFpara. Bu tutarı ÜFF restorana aktarır.
- `collectedOnDelivery`: Restoranın kapıda kendisinin aldığı tutar.

## 5. Webhook

Restoran panele webhook adresi girdiyse ÜFF her olayda bu adrese `POST` atar.
Gövde, `GET /events` cevabındaki tek bir olayla aynıdır.

| Olay | Ne zaman |
|---|---|
| `order.created` | Yeni sipariş restorana düştüğünde |
| `order.status_changed` | Onay, yola çıkış, teslim, iptal ya da ret olduğunda |
| `order.refund_updated` | Online ödemenin iade durumu değiştiğinde |
| `test` | Restoran panelde "Dene" butonuna bastığında |

Gönderilen başlıklar:

```
Content-Type: application/json
User-Agent: UFF-Webhook/1
X-UFF-Event: order.created
X-UFF-Delivery: 41                      (olay numarası; aynı olay tekrar gelebilir)
X-UFF-Signature: t=1766055720,v1=5d1c…  (HMAC-SHA256)
```

**İmza doğrulama:** `v1` değeri `HMAC_SHA256(whsec_anahtarı, t + "." + ham_gövde)`
işleminin hex sonucudur. Eski istekleri reddetmek için `t` değerinin son 5 dakika
içinde olduğunu da kontrol edin.

```js
const [, t, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(req.headers['x-uff-signature']);
const expected = crypto.createHmac('sha256', WHSEC).update(`${t}.${rawBody}`).digest('hex');
const ok = crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected));
```

Programın 8 saniye içinde `2xx` dönmesi gerekir. Aksi hâlde ÜFF olayı 10 saniye,
1 dakika ve 5 dakika sonra tekrar gönderir. Aynı olay birden fazla gelebileceği için
`X-UFF-Delivery` numarasına göre tekrarları ayıklayın. Webhook'lar kaybolabilir;
kesin sonuç için `GET /events` ile eksik olayları tamamlayın. Canlı ortamda webhook
adresinin herkese açık bir `https://` adresi olması gerekir.

## 6. Hatalar

| Kod | Anlamı |
|---|---|
| `400` | Geçersiz istek ya da geçersiz durum geçişi (`message` alanı Türkçe açıklama içerir) |
| `401` | Anahtar yok, yanlış, silinmiş ya da restoran kapatılmış |
| `404` | Sipariş bu restorana ait değil ya da yok |
| `409` | Sipariş aynı anda başka yerden güncellendi; siparişi tekrar okuyun |

## 7. KVKK ve kişisel veri

- Müşteri adı, adresi ve sipariş notu teslimat için her zaman paylaşılır.
- **Müşteri telefonu** yalnızca restoran o anahtar için panelde "Müşteri telefon
  numarasını paylaş" seçeneğini açıp KVKK onayını verdiyse paylaşılır. Açılmadıysa
  `customer.phone` alanı `null` gelir. Restoran bu izni istediği an kapatabilir.
- Programa aktarılan kişisel verilerde veri sorumlusu restorandır, program ise veri
  işleyendir. Programın bu verileri yalnızca siparişin hazırlanması ve teslimi için
  kullanması, gereğinden uzun saklamaması ve üçüncü kişilerle paylaşmaması gerekir.
- ÜFF olay kayıtlarında kişisel veri tutmaz. Olaylar 30 gün sonra silinir.

## 8. İletişim

Entegrasyon soruları ve test anahtarı için ÜFF ekibiyle iletişime geçin.

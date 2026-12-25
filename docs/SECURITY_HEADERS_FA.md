# هدرهای امنیتی و کش — وضعیت واقعی و اقدام مالک

## وضعیت فعلی (صادقانه)

- **API (Cloudflare Worker):** هدرهای امنیتی در کد اعمال می‌شوند
  (`api/src/security.ts`): `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox`،
  `X-Frame-Options: DENY`، `X-Content-Type-Options: nosniff`،
  `Referrer-Policy`، `Cross-Origin-Resource-Policy`، `Permissions-Policy` و در
  production ‏`Strict-Transport-Security`. پاسخ‌های خام رسانه/سند هم همین هدرها را می‌گیرند.
- **فرانت (GitHub Pages):** فایل `public/_headers` روی GitHub Pages **اعمال نمی‌شود**
  (آن فایل مخصوص Cloudflare Pages/Netlify است). GitHub Pages هدر سفارشی نمی‌دهد.
  به‌جای آن، در build تولیدی یک CSP به‌صورت `<meta>` داخل `index.html` تزریق می‌شود
  (`vite.config.ts`، فقط build تا پیش‌نمایش AI Studio/HMR نشکند) و
  `<meta name="referrer">` هم هست. اما `X-Frame-Options`/`frame-ancestors`،
  `Strict-Transport-Security` و کش طولانی فایل‌های هش‌دار با meta ممکن نیست.
- **کش فایل‌های فرانت:** GitHub Pages برای همه‌چیز `Cache-Control: max-age=600` می‌دهد؛
  از داخل مخزن قابل تغییر نیست.

## اقدام مالک (با تأیید صریح، در داشبورد Cloudflare — بدون تغییر استقرار)

چون دامنه روی Cloudflare است و فقط مسیر `/api/*` به Worker می‌رود، یک
**Transform Rule → Modify Response Header** روی بقیه مسیرها همه هدرها و کش را درست می‌کند:

1. Cloudflare Dashboard → دامنه `arayeshgahyar.ir` → Rules → Transform Rules →
   Create rule → Modify Response Header.
2. شرط (When incoming requests match):
   `Hostname equals arayeshgahyar.ir` و `URI Path does not start with /api/`
   (همین را برای `www` هم تکرار کنید یا هر دو hostname را در شرط بیاورید).
3. هدرها (Set static):
   - `Content-Security-Policy`: همان مقدار داخل `public/_headers`
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `X-Frame-Options: SAMEORIGIN`
   - `Cross-Origin-Opener-Policy: same-origin-allow-popups`
   - `Cross-Origin-Resource-Policy: same-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
4. کش (قاعده دوم، فقط فایل‌های هش‌دار و فونت):
   - شرط: `URI Path starts with /assets/` → `Cache-Control: public, max-age=31536000, immutable`
   - شرط: `URI Path starts with /fonts/` → `Cache-Control: public, max-age=2592000`
   - برای `/` و `/index.html` و `/404.html` کش را `public, max-age=0, must-revalidate` بگذارید
     تا انتشار جدید فوراً دیده شود.
5. بعد از ساخت، با `curl -I https://arayeshgahyar.ir/` هدرها را بررسی کنید و
   ورود، Turnstile، ورود با گوگل و نقشه را یک‌بار تست کنید.

نکته: تا وقتی این قاعده ساخته نشود، سایت با CSP متا کار می‌کند ولی ضدکلیک‌جکینگ
(`frame-ancestors`) و کش طولانی فرانت فعال نیست. هیچ‌کدام از این‌ها نیازمند
سرویس خارجی، کارت بانکی یا تغییر محل استقرار نیست.


## حمله مرد میانی (MITM) — تنظیمات مالک در Cloudflare

در کد اعمال شده: API تولیدی فقط روی `arayeshgahyar.ir` و `www.arayeshgahyar.ir`
پاسخ می‌دهد؛ Origin فقط دو نشانی دقیق HTTPS است؛ به `X-Forwarded-For`،
`X-Forwarded-Host` و Host جعلی اعتماد نمی‌شود؛ کوکی نشست `__Host-` و
Secure/HttpOnly/SameSite است؛ CSP فرانت `upgrade-insecure-requests` دارد؛
اسکریپت خارجی تلگرام در مینی‌اپ حذف و امضای initData در سرور بررسی می‌شود؛
تغییرمسیر ایمیل فقط به میزبان دقیق گوگل و فقط HTTPS دنبال می‌شود.

این موارد دست مالک است و بدون تأیید او در تولید تغییر نکرده‌اند:
1. SSL/TLS → Overview: حالت **Full (Strict)**.
2. SSL/TLS → Edge Certificates: **Always Use HTTPS = On**،
   **Minimum TLS Version = 1.2** (یا 1.3 اگر کاربران مشکلی ندارند)،
   **Automatic HTTPS Rewrites = On**.
3. SSL/TLS → Edge Certificates → HSTS: فعال با max-age حداقل ۶ ماه و
   includeSubDomains؛ **preload را فعلاً نزنید** تا همه زیردامنه‌ها آماده باشند.
4. DNS: **DNSSEC = On** و ثبت DS نزد ثبت‌کننده دامنه.
5. Workers: اگر مسیر `workers.dev` برای `arayeshgahyar-api` لازم نیست،
   آن را غیرفعال کنید تا درِ جانبی دور Cloudflare/WAF بسته شود.
6. Security → WAF/Rate limiting: برای `/api/v1/auth/*` و
   `/api/v1/telegram/webhook` محدودیت نرخ لبه بگذارید؛ وب‌هوک همچنان
   با سکرت تلگرام در سرور بررسی می‌شود.
7. Transform Rule هدرها و کش، طبق بخش بالا.

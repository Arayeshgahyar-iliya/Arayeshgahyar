# خصوصی‌کردن مخزن بدون خوابیدن سایت — راهنمای مالک

مخزن: `Arayeshgahyar-iliya/Arayeshgahyar` — هدف: فقط مالک، Muse و
Google AI Studio به کد دسترسی داشته باشند. **هیچ تنظیمی بدون تأیید
مالک تغییر داده نشده است.**

## هشدار اصلی

اگر اکانت GitHub رایگان (Free شخصی) باشد، GitHub Pages فقط برای مخزن
عمومی کار می‌کند. خصوصی‌کردن مخزن، سایت منتشرشده را خودکار از انتشار
خارج می‌کند و `arayeshgahyar.ir` می‌خوابد. پس **اول** راه انتشار جایگزین
را آماده و تست کنید، **بعد** مخزن را خصوصی کنید.

## راه پیشنهادی (رایگان، بدون کارت خارجی)

1. فرانت‌اند را موازی روی **Cloudflare Pages** یا **Workers Static
   Assets + Workers Builds** بالا بیاورید (هر دو مخزن خصوصی را
   پشتیبانی می‌کنند؛ Cloudflare برای پروژه‌های جدید Workers Builds را
   پیشنهاد می‌کند). پروژه جدا از Worker فعلی API باشد تا ربات و API
   دست نخورند.
2. روی آدرس موقت `pages.dev`/`workers.dev` تست کنید: صفحه اصلی،
   مسیرهای عمیق SPA، `/miniapp`، مسیرهای `/api/*` و وبهوک ربات زیر
   سایه فرانت‌اند نروند، هدرهای امنیتی و کش درست باشند.
3. دامنه `arayeshgahyar.ir` را به انتشار Cloudflare منتقل کنید؛ سایت،
   API و ربات را زنده تست کنید. رکوردهای DNS مربوط به GitHub Pages و
   دامنه اختصاصی در تنظیمات Pages را حذف کنید (وگرنه خطر تصاحب دامنه).
4. دسترسی‌ها را ممیزی کنید: Collaboratorها،
   `Settings → Applications` (Installed و Authorized)، Deploy Keyها و
   Webhookها؛ هر مورد ناشناس حذف شود. 2FA گیت‌هاب فعال باشد.
5. هر دو اپ Muse و Google AI Studio را روی
   **Only select repositories** و فقط همین مخزن بگذارید:
   `Settings → Applications → Installed GitHub Apps → Configure`.
   اپ Google AI Studio را Uninstall/Revoke نکنید؛ گزارش شده قطع و وصل
   دوباره گاهی اتصال پروژه موجود به مخزن موجود را گم می‌کند.
6. از مخزن یک Clone/ZIP پشتیبان بگیرید؛ تعداد Fork و Star را یادداشت
   کنید (برنمی‌گردند).
7. خصوصی کنید: داخل مخزن `Settings → Danger Zone → Change visibility
   → Private`، تأیید مخزن، `I have read and understand these
   effects`، بعد `Make this repository private`.
8. بلافاصله تست کنید: سایت و دامنه، API و وبهوک ربات، یک Sync کوچک در
   AI Studio، خواندن/تغییر توسط Muse، و یک انتشار خودکار Cloudflare
   با یک Push کوچک.
9. سقف هزینه Actions (Spending limit) را صفر بگذارید تا قبض نیاید؛ در
   مخزن خصوصی Actions از سهمیه ماهانه پلن مصرف می‌کند.

## چیزهایی که باید بدانید

- Forkهای عمومی فعلی خصوصی نمی‌شوند و Cloneهای گرفته‌شده پس گرفته
  نمی‌شوند؛ هر سکرتی که روزی در تاریخچه مخزن عمومی بوده باید Rotate
  شود. خصوصی‌شدن گذشته را پاک نمی‌کند. (کلید قدیمی Firebase در تاریخچه
  همان موردی است که باید در Google Cloud لغو شود.)
- Starها و Watcherها پاک می‌شوند و برنمی‌گردند.
- Secret Scanning و Code Scanning برای مخزن خصوصی شخصی روی Free/Pro
  نیست؛ Dependabot می‌ماند. جایگزین: `npm run check:security` در CI و
  قبل از Push (در این مخزن هست).
- Protected Branch در مخزن خصوصی فقط با Pro است؛ روی Free انضباط PR
  مهم‌تر می‌شود.
- کد فرانت‌اند منتشرشده همیشه در مرورگر مشتری دیده می‌شود؛ خصوصی‌شدن
  سورس و تاریخچه و کد Worker/ربات را پنهان می‌کند، نه خروجی سایت را.
  سکرت هرگز داخل فرانت‌اند نباشد.
- Cloudflare هم به‌عنوان اپ منتشرکننده به مخزن دسترسی می‌گیرد؛ آن را
  هم فقط روی همین مخزن محدود کنید.

## گزینه‌های دیگر

- **GitHub Pro:** کم‌تغییرترین راه و Pages می‌ماند، ولی پولی و نیازمند
  پرداخت خارجی است و با قطع اشتراک سایت می‌خوابد؛ با محدودیت «بدون
  کارت خارجی» سازگار نیست.
- **مخزن عمومی جدا فقط برای خروجی Build:** رایگان ولی پیچیده، توکن
  بین‌مخزنی لازم دارد و خطر انتشار اشتباهی سورس/سکرت دارد؛ نسبت به
  Cloudflare توصیه نمی‌شود.

## منابع رسمی

- https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- https://docs.github.com/en/get-started/learning-about-github/githubs-plans
- https://developers.cloudflare.com/pages/get-started/git-integration
- https://developers.cloudflare.com/workers/static-assets/migration-guides/github-pages-to-workers/
- https://codelabs.developers.google.com/vibe-code-with-gemini-in-aistudio

import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { ROUTES } from '../lib/routes';

export default function NotFoundPage() {
  return (
    <Layout>
      <main id="main-content" className="flex-1 max-w-3xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-10 sm:py-16 lg:py-24 flex flex-col items-center justify-center text-center gap-6">
        <div className="w-20 h-20 rounded-full bg-surface-container border border-primary/40 flex items-center justify-center text-primary shadow-[0_0_28px_rgba(25,230,230,0.18)]">
          <span className="material-symbols-outlined text-[38px]" aria-hidden="true">
            explore_off
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <span className="font-label text-label-md text-primary tabular-nums">خطای ۴۰۴</span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
            صفحه موردنظر پیدا نشد
          </h1>
          <p className="font-body text-body-md text-on-surface-variant max-w-md mx-auto">
            نشانی واردشده وجود ندارد یا جابه‌جا شده است. می‌توانید از طریق بخش‌های زیر به مسیر درست بازگردید.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to={ROUTES.home}
            className="min-h-[46px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md inline-flex items-center justify-center"
          >
            بازگشت به صفحه اصلی
          </Link>
          <Link
            to={ROUTES.salons}
            className="min-h-[46px] px-6 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary"
          >
            مشاهده آرایشگاه‌های شیراز
          </Link>
          <Link
            to={ROUTES.store}
            className="min-h-[46px] px-6 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary"
          >
            فروشگاه تخصصی
          </Link>
          <Link
            to={ROUTES.contact}
            className="min-h-[46px] px-6 rounded-xl bg-surface-container-low border border-outline-variant text-secondary font-label text-label-md inline-flex items-center justify-center hover:border-primary hover:text-pearl"
          >
            تماس و پشتیبانی
          </Link>
        </div>
      </main>
    </Layout>
  );
}

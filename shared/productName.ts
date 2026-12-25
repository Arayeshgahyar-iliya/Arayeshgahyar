/** Short product names stay readable on small shop cards and in the bot. */
export const PRODUCT_NAME_MAX_LENGTH = 60;
export const PRODUCT_NAME_MIN_LENGTH = 2;

export function normalizeProductName(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function productNameLength(value: unknown): number {
  return [...normalizeProductName(value)].length;
}

export function productNameError(value: unknown): string | null {
  const length = productNameLength(value);
  if (length < PRODUCT_NAME_MIN_LENGTH) return 'نام محصول باید دست‌کم ۲ نویسه باشد.';
  if (length > PRODUCT_NAME_MAX_LENGTH) {
    return `نام محصول حداکثر ${PRODUCT_NAME_MAX_LENGTH} نویسه باشد تا در سایت و ربات خوانا بماند؛ جزئیات بیشتر را در توضیحات بنویسید.`;
  }
  return null;
}

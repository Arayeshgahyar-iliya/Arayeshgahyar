export interface PasswordAssessment {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  message: string;
  valid: boolean;
}

const COMMON = ['123456', '12345678', 'password', 'qwerty', '111111', '000000', 'abc123', '123123'];

/** One rule everywhere: under 6 characters or any space is rejected;
 * registration additionally needs 8+. Strength is shown beautifully. */
export function assessPassword(password: string, minLength = 8): PasswordAssessment {
  if (!password) return { score: 0, label: 'رمز عبور', message: 'رمز عبور را وارد کنید.', valid: false };
  if (/\s/.test(password)) {
    return { score: 0, label: 'نامعتبر', message: 'رمز عبور نباید فاصله داشته باشد؛ فاصله‌ها را حذف کنید.', valid: false };
  }
  if (password.length < 6) {
    return { score: 0, label: 'خیلی ضعیف', message: 'رمز عبور کمتر از ۶ کاراکتر است و پذیرفته نمی‌شود.', valid: false };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  if (COMMON.includes(password.toLowerCase()) || /^(.)\1+$/.test(password) || '0123456789'.includes(password)) {
    score = Math.min(score, 1);
  }
  const clamped = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4;
  const labels = ['', 'ضعیف', 'متوسط', 'قوی', 'بسیار قوی'];
  const valid = password.length >= minLength && clamped >= 2;
  return {
    score: clamped,
    label: labels[clamped],
    message: valid
      ? 'رمز عبور مناسب است.'
      : password.length < minLength
        ? `برای ساخت حساب حداقل ${minLength} کاراکتر لازم است.`
        : 'رمز ضعیف است؛ حرف بزرگ و کوچک، عدد و نشانه اضافه کنید.',
    valid,
  };
}

export function passwordError(password: string, minLength = 8): string | null {
  const a = assessPassword(password, minLength);
  return a.valid ? null : a.message;
}

export interface PasswordTip {
  text: string;
  done: boolean;
}

export interface PasswordAssessment {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  message: string;
  valid: boolean;
  tips: PasswordTip[];
}

const COMMON = ['123456', '12345678', 'password', 'qwerty', '111111', '000000', 'abc123', '123123'];

function isCommon(password: string): boolean {
  return (
    COMMON.includes(password.toLowerCase()) ||
    /^(.)\1+$/.test(password) ||
    '0123456789'.includes(password)
  );
}

/**
 * One rule everywhere: under 6 characters or any space is rejected;
 * anything longer is accepted, even when weak — the checklist then
 * tells the user exactly how to make it stronger, like professional
 * sites. Only common/sequential/repeated passwords stay rejected.
 * Owner/admin creation passes a higher minLength.
 */
export function assessPassword(password: string, minLength = 6): PasswordAssessment {
  const tips: PasswordTip[] = [
    { text: `حداقل ${minLength === 10 ? '۱۰' : '۶'} کاراکتر`, done: password.length >= minLength },
    { text: 'حرف بزرگ و کوچک انگلیسی', done: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { text: 'عدد', done: /\d/.test(password) },
    { text: 'نشانه مثل ! یا #', done: /[^A-Za-z0-9]/.test(password) },
    { text: '۱۲ کاراکتر یا بیشتر، برای امنیت بالاتر', done: password.length >= 12 },
  ];
  if (!password) {
    return { score: 0, label: 'رمز عبور', message: 'رمز عبور را وارد کنید.', valid: false, tips };
  }
  if (/\s/.test(password)) {
    return {
      score: 0,
      label: 'نامعتبر',
      message: 'رمز عبور نباید فاصله داشته باشد؛ فاصله‌ها را حذف کنید.',
      valid: false,
      tips,
    };
  }
  if (password.length < 6) {
    return {
      score: 0,
      label: 'خیلی ضعیف',
      message: 'رمز عبور کمتر از ۶ کاراکتر است و پذیرفته نمی‌شود.',
      valid: false,
      tips,
    };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  const common = isCommon(password);
  if (common) score = Math.min(score, 1);
  const clamped = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4;
  const labels = ['', 'ضعیف', 'متوسط', 'قوی', 'بسیار قوی'];
  const valid = password.length >= minLength && !common;
  const missing = tips.filter((t) => !t.done).map((t) => t.text);
  return {
    score: clamped,
    label: labels[clamped],
    message: common
      ? 'این رمز خیلی رایج و قابل حدس است؛ یک رمز دیگر انتخاب کنید.'
      : password.length < minLength
        ? `برای این حساب حداقل ${minLength === 10 ? '۱۰' : '۶'} کاراکتر لازم است.`
        : clamped >= 3
          ? 'رمز عبور مناسب است.'
          : `قابل قبول است؛ برای قوی‌تر شدن: ${missing.slice(0, 3).join('، ')} اضافه کنید.`,
    valid,
    tips,
  };
}

export function passwordError(password: string, minLength = 6): string | null {
  const a = assessPassword(password, minLength);
  return a.valid ? null : a.message;
}

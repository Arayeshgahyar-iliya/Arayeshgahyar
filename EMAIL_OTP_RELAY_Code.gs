/**
 * ArayeshgahYar — Email OTP relay (Google Apps Script) v2
 *
 * Security model:
 * - Secret lives in Script Properties (EMAIL_RELAY_SECRET), never in code.
 *   Run setupEmailRelay() once from the editor; it generates a strong secret
 *   and shows it ONE time. Put the same value in Cloudflare as
 *   EMAIL_WEBHOOK_SECRET. Never paste it in chat or commit it.
 * - Fail-closed: if the secret is missing/short, nothing is sent.
 * - Structured payload preferred: { secret, to, purpose, code, name, requestId }
 *   The email subject/body are built HERE from a fixed template, so this
 *   endpoint cannot be turned into a general spam/phishing relay even if
 *   the secret leaks. Legacy payload { secret, to, subject, text, html }
 *   is accepted only if it strictly matches the site's OTP format.
 * - Per-recipient + global rate limits, replay protection via requestId,
 *   daily quota guard, generic error responses (no internal details).
 */

var PURPOSES_ = {
  login: 'ورود به حساب کاربری',
  verify: 'تأیید آدرس ایمیل',
  reset: 'بازیابی رمز عبور',
  email_change: 'تغییر ایمیل حساب کاربری',
  password_change: 'تغییر رمز عبور حساب کاربری'
};

function setupEmailRelay() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('EMAIL_RELAY_SECRET') || '';
  if (secret.length < 32) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('EMAIL_RELAY_SECRET', secret);
  }
  Logger.log('EMAIL_RELAY_SECRET (copy to Cloudflare EMAIL_WEBHOOK_SECRET, then clear this log): ' + secret);
  Logger.log('Remaining daily mail quota: ' + MailApp.getRemainingDailyQuota());
}

function doGet() {
  return json_({ ok: true, service: 'arayeshgahyar-email-relay', version: 2 });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return json_({ ok: false, error: 'bad_request' });
    if (e.postData.contents.length > 20000) return json_({ ok: false, error: 'too_large' });

    var data;
    try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json_({ ok: false, error: 'bad_request' });

    var expected = PropertiesService.getScriptProperties().getProperty('EMAIL_RELAY_SECRET') || '';
    if (expected.length < 32) return json_({ ok: false, error: 'not_configured' });
    if (!constantTimeEquals_(String(data.secret || ''), expected)) {
      return json_({ ok: false, error: 'unauthorized' });
    }

    var to = String(data.to || '').trim().toLowerCase();
    if (!isValidEmail_(to)) return json_({ ok: false, error: 'invalid_recipient' });

    var msg = buildMessage_(data);
    if (!msg) return json_({ ok: false, error: 'invalid_payload' });

    var limit = checkLimits_(to, String(data.requestId || ''));
    if (limit) return json_({ ok: false, error: limit });

    if (MailApp.getRemainingDailyQuota() < 1) return json_({ ok: false, error: 'quota_exceeded' });

    MailApp.sendEmail({
      to: to,
      subject: msg.subject,
      body: msg.text,
      htmlBody: msg.html,
      name: 'آرایشگاه‌یار',
      noReply: true
    });
    return json_({ ok: true });
  } catch (err) {
    console.error('email relay failed: ' + (err && err.message ? err.message : 'unknown'));
    return json_({ ok: false, error: 'send_failed' });
  }
}

function otpHtml_(name, label, code) {
  var spaced = code.split('').join(' ');
  return (
    '<div dir="rtl" style="display:none;max-height:0;overflow:hidden;opacity:0;">کد ' + escapeHtml_(label) + ' شما: ' + code + ' — تا ۱۰ دقیقه معتبر است.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="background:#04070b;background:radial-gradient(720px 420px at 50% -80px,#0d2b33 0%,#04070b 62%);padding:28px 12px;font-family:Tahoma,Arial,sans-serif;"><tr><td align="center"><table role="presentation" w' +
    'idth="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;background:#0a1119;background:linear-gradient(165deg,#0d1622 0%,#070d14 55%,#0a141c 100%);border-radius:22px;overflow:hidden;border:1px solid #1e3a42;box-shadow:0 18px 50px rgba(0,0,0,.55),0 0 0 1px rgba(25,230,230,.05),0 0 42px rgba(25,230,230,.07);"><tr><td style="height:6px;line-height:6px;font-size:0;background:#19e6e6;background:repeati' +
    'ng-linear-gradient(45deg,#19e6e6 0 14px,#0a1119 14px 22px,#e5c158 22px 36px,#0a1119 36px 44px);">&nbsp;</td></tr><tr><td style="padding:34px 32px 6px;text-align:center;"><table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td align="center" valign="middle" style="width:62px;height:62px;border-radius:50%;border:1.5px solid #e5c158;background:#0d1b26;background:radial-gradient(circle at 32% 28' +
    '%,#14303d 0%,#0a141c 70%);font-size:27px;font-weight:700;color:#f4da88;box-shadow:0 0 22px rgba(229,193,88,.22),inset 0 0 0 4px rgba(229,193,88,.08);">آ</td></tr></table><div style="margin-top:16px;font-size:27px;font-weight:700;color:#f2f7f8;">آرایشگاه<span style="color:#19e6e6;">‌یار</span></div><div style="margin-top:7px;font-size:12px;letter-spacing:.4px;color:#8fa8b5;">پیدا کن، مقایسه کن، نوبت بگیر</div><table r' +
    'ole="presentation" cellpadding="0" cellspacing="0" align="center" style="margin-top:18px;"><tr><td style="width:52px;height:1px;background:#26434d;line-height:1px;font-size:0;">&nbsp;</td><td style="padding:0 10px;color:#e5c158;font-size:10px;">◆</td><td style="width:52px;height:1px;background:#26434d;line-height:1px;font-size:0;">&nbsp;</td></tr></table></td></tr><tr><td style="padding:22px 36px 4px;text-align:cente' +
    'r;"><p style="margin:0 0 8px;font-size:16px;font-weight:700;color:#f2f7f8;">' + escapeHtml_(name) + ' سلام،</p><p style="margin:0;font-size:14px;line-height:2;color:#a9bfc9;">کد یکبار مصرف شما برای <strong style="color:#f4da88;">' + escapeHtml_(label) + '</strong>:</p></td></tr><tr><td style="padding:18px 36px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td dir="ltr" align="center" style="background:#06131a;backgroun' +
    'd:linear-gradient(180deg,#0a2029 0%,#06131a 100%);border:1.5px solid #19e6e6;border-radius:16px;padding:22px 10px 18px;font-size:40px;font-weight:700;letter-spacing:7px;color:#19e6e6;font-family:Consolas,Menlo,monospace;text-shadow:0 0 18px rgba(25,230,230,.45);box-shadow:inset 0 0 26px rgba(25,230,230,.08),0 0 24px rgba(25,230,230,.14);">' + spaced + '</td></tr></table><p style="margin:14px 0 0;text-align:center;font-size' +
    ':12.5px;color:#8fa8b5;">تا <strong style="color:#19e6e6;">۱۰ دقیقه</strong> معتبر است و فقط یک بار قابل استفاده است.</p></td></tr><tr><td style="padding:18px 36px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#171207;background:linear-gradient(180deg,#1c1608 0%,#141005 100%);border:1px solid #57451a;border-right:3px solid #e5c158;border-radius:12px;padding:13' +
    'px 16px;font-size:12.5px;line-height:1.95;color:#e8d5a3;text-align:right;">اگر شما این درخواست را ثبت نکرده‌اید، این پیام را نادیده بگیرید. کد را با هیچ‌کس به اشتراک نگذارید. حتی پشتیبانی آرایشگاه‌یار از شما درخواست این کد را نخواهد کرد.</td></tr></table></td></tr><tr><td style="background:#060b11;border-top:1px solid #1a2f38;padding:20px 32px 24px;text-align:center;"><a href="https://arayeshgahyar.ir" style="font-size:13.5px;font-weight:700;color:#19' +
    'e6e6;text-decoration:none;letter-spacing:.3px;">arayeshgahyar.ir</a><div style="margin-top:7px;font-size:12px;color:#718a96;">پشتیبانی: <a href="mailto:arayeshgahyar@atomicmail.io" style="color:#a9bfc9;text-decoration:none;">arayeshgahyar@atomicmail.io</a></div></td></tr><tr><td style="height:6px;line-height:6px;font-size:0;background:#19e6e6;background:repeating-linear-gradient(45deg,#19e6e6 0 14px,#0a1119 14px 22px' +
    ',#e5c158 22px 36px,#0a1119 36px 44px);">&nbsp;</td></tr></table></td></tr></table>'
  );
}

function buildMessage_(data) {
  // Preferred structured payload: template is fixed here, caller only
  // supplies purpose + 6-digit code + optional display name.
  if (data.purpose || data.code) {
    var label = PURPOSES_[String(data.purpose || '')];
    var code = String(data.code || '');
    if (!label || !/^\d{6}$/.test(code)) return null;
    var name = sanitizeName_(data.name);
    return {
      subject: 'کد ' + label + ': ' + code + ' — آرایشگاه‌یار',
      text: name + ' سلام،\n' +
        'کد یکبار مصرف شما برای ' + label + ' در آرایشگاه‌یار:\n\n' +
        '    ' + code + '\n\n' +
        'این کد تا ۱۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.\n' +
        'اگر شما این درخواست را ثبت نکرده‌اید، این پیام را نادیده بگیرید.\n' +
        'کد را با هیچ‌کس به اشتراک نگذارید. حتی پشتیبانی آرایشگاه‌یار از شما درخواست این کد را نخواهد کرد.\n\n' +
        'آرایشگاه‌یار — arayeshgahyar.ir\n' +
        'پشتیبانی: arayeshgahyar@atomicmail.io',
      html: otpHtml_(name, label, code)
    };
  }

  // Legacy payload from the current Worker: accept ONLY the site's own
  // OTP format, with strict size/shape limits. Anything else is rejected
  // so this cannot be used as a general-purpose mail relay.
  var subject = String(data.subject || '');
  var text = String(data.text || '');
  var html = String(data.html || '');
  if (subject.length > 120 || /[\r\n]/.test(subject)) return null;
  if (subject.indexOf('کد ') !== 0 || subject.indexOf('آرایشگاه‌یار') === -1) return null;
  if (text.length < 20 || text.length > 2000) return null;
  if (html.length > 8000) return null;
  if (!/\b\d{6}\b/.test(text)) return null;
  if (/<\s*(script|iframe|form)\b/i.test(html)) return null;
  var links = html.match(/<a\b[^>]*>/gi) || [];
  for (var i = 0; i < links.length; i++) {
    var href = links[i].match(/href\s*=\s*["']([^"']+)["']/i);
    if (href) {
      var url = href[1];
      if (!/^https?:\/\/arayeshgahyar\.ir(?:\/|$)/i.test(url) &&
          !/^mailto:arayeshgahyar@atomicmail\.io$/i.test(url)) return null;
    }
  }
  return { subject: subject, text: text, html: html || undefined };
}

function checkLimits_(to, requestId) {
  var cache = CacheService.getScriptCache();
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    if (requestId) {
      if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) return 'invalid_request_id';
      if (cache.get('req_' + requestId)) return 'duplicate_request';
    }
    // Max 1 email per recipient per 60s, max 5 per recipient per hour.
    if (cache.get('cool_' + to)) return 'rate_limited';
    var hourKey = 'hour_' + to;
    var hourCount = Number(cache.get(hourKey) || 0);
    if (hourCount >= 5) return 'rate_limited';
    // Global burst guard: max 60 sends per hour across all recipients.
    var globalKey = 'global_hour';
    var globalCount = Number(cache.get(globalKey) || 0);
    if (globalCount >= 60) return 'rate_limited';

    cache.put('cool_' + to, '1', 60);
    cache.put(hourKey, String(hourCount + 1), 3600);
    cache.put(globalKey, String(globalCount + 1), 3600);
    if (requestId) cache.put('req_' + requestId, '1', 3600);
    return null;
  } finally {
    lock.releaseLock();
  }
}

function isValidEmail_(email) {
  if (!email || email.length > 254) return false;
  if (/[\s,;<>]/.test(email)) return false; // single recipient only
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function sanitizeName_(name) {
  var clean = String(name || '').replace(/[<>\r\n]/g, '').trim().slice(0, 60);
  return clean || 'کاربر گرامی';
}

function escapeHtml_(text) {
  return String(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function constantTimeEquals_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

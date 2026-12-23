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
  return '<div dir="rtl" style="display:none;max-height:0;overflow:hidden;opacity:0;">کد ' + escapeHtml_(label) + ' شما: ' + code + ' — تا ۱۰ دقیقه معتبر است.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="background:#070d13;padding:36px 12px;font-family:Tahoma,Arial,sans-serif;"><tr><td align="center"><table role="presentation" width="440" cellpadding="0" cellspacing="0" style="max-width:440px;width:100%;background:#0d151d;border:1px solid #1c2b36;border-radius:16px;"><tr><td style="padding:30px 32px 0;text-align:center;font-size:19px;font-weight:700;color:#eef4f6;">آرایشگاه<span style="color:#19e6e6;">‌یار</span></td></tr><tr><td style="padding:20px 32px 0;text-align:center;font-size:14px;line-height:2;color:#9db4bf;">' + escapeHtml_(name) + ' سلام،<br>کد یکبار مصرف شما برای ' + escapeHtml_(label) + ':</td></tr><tr><td style="padding:18px 32px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td dir="ltr" align="center" style="background:#08131a;border:1px solid #1e3a42;border-radius:12px;padding:18px 8px;font-size:38px;font-weight:700;letter-spacing:8px;color:#19e6e6;font-family:Consolas,Menlo,monospace;">' + spaced + '</td></tr></table></td></tr><tr><td style="padding:16px 32px 0;text-align:center;font-size:12.5px;line-height:1.9;color:#7d94a1;">تا ۱۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.<br>کد را با هیچ‌کس، حتی پشتیبانی، به اشتراک نگذارید.</td></tr><tr><td style="padding:22px 32px 26px;text-align:center;font-size:12px;color:#5f7683;"><a href="https://arayeshgahyar.ir" style="color:#19e6e6;text-decoration:none;">arayeshgahyar.ir</a></td></tr></table></td></tr></table>';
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

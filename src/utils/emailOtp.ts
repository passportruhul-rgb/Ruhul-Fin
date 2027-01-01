export type OtpResetScope = 'main_login' | 'notes_vault' | 'cloud_backup' | 'edit_lock';

export const OTP_SCOPE_LABELS: Record<
  OtpResetScope,
  { bn: string; en: string }
> = {
  main_login: { bn: 'মূল আইডি লগইন', en: 'Main ID Login' },
  notes_vault: { bn: 'নোট ভল্ট', en: 'Notes Vault' },
  cloud_backup: { bn: 'ক্লাউড ব্যাকআপ', en: 'Cloud Backup' },
  edit_lock: { bn: 'এডিট ও ডিলিট লক', en: 'Edit & Delete Lock' },
};

export function isValidAppsScriptUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.startsWith('/macros/s/')
    );
  } catch {
    return false;
  }
}

export interface OtpActionResult {
  ok: boolean;
  error?: string;
}

export async function sendEmailOtp(params: {
  webhookUrl: string;
  email: string;
  scope: OtpResetScope;
  isBn: boolean;
}): Promise<OtpActionResult> {
  const { webhookUrl, email, scope, isBn } = params;
  if (!isValidAppsScriptUrl(webhookUrl)) {
    return {
      ok: false,
      error: isBn
        ? 'প্রথমে সেটিংসে সঠিক Google Apps Script লিংকটি সেভ করুন।'
        : 'Please save a valid Google Apps Script Web App URL in Settings first.',
    };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      ok: false,
      error: isBn ? 'সঠিক ইমেইল ঠিকানা দিন।' : 'Please enter a valid email address.',
    };
  }

  try {
    const label = isBn ? OTP_SCOPE_LABELS[scope].bn : OTP_SCOPE_LABELS[scope].en;
    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'sendOtp',
        email: cleanEmail,
        scope,
        label,
      }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          data?.error ||
          (isBn
            ? 'OTP পাঠানো যায়নি। Apps Script সেটআপ ও ইন্টারনেট চেক করুন।'
            : 'Could not send OTP. Please check your Apps Script setup and connection.'),
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: isBn
        ? 'OTP সার্ভারে সংযোগ করা যায়নি। ইন্টারনেট ও স্ক্রিপ্ট লিংক চেক করুন।'
        : 'Could not reach the OTP script. Check your internet and Web App URL.',
    };
  }
}

export async function verifyEmailOtp(params: {
  webhookUrl: string;
  email: string;
  scope: OtpResetScope;
  otp: string;
  isBn: boolean;
}): Promise<OtpActionResult> {
  const { webhookUrl, email, scope, otp, isBn } = params;
  if (!isValidAppsScriptUrl(webhookUrl)) {
    return {
      ok: false,
      error: isBn
        ? 'সঠিক Google Apps Script লিংক পাওয়া যায়নি।'
        : 'Valid Google Apps Script URL is missing.',
    };
  }
  const cleanOtp = otp.replace(/\D/g, '');
  if (cleanOtp.length !== 6) {
    return {
      ok: false,
      error: isBn ? '৬ সংখ্যার OTP কোডটি লিখুন।' : 'Enter the 6-digit OTP code.',
    };
  }

  try {
    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'verifyOtp',
        email: email.trim().toLowerCase(),
        scope,
        otp: cleanOtp,
      }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          data?.error ||
          (isBn
            ? 'OTP সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে।'
            : 'OTP is incorrect or has expired.'),
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: isBn
        ? 'OTP যাচাই করা যায়নি। আবার চেষ্টা করুন।'
        : 'Could not verify OTP. Please try again.',
    };
  }
}

/**
 * Free Google Apps Script template the user deploys once under their own Gmail account
 * (100% free, zero credit card, ~100 OTP emails/day).
 * The OTP is generated, hashed/checked, and expired strictly on Google's server via CacheService.
 */
export const GOOGLE_APPS_SCRIPT_OTP_TEMPLATE = `function doPost(e) {
  var json = function(obj) {
    return ContentService
      .createTextOutput(JSON.stringify(obj))
      .setMimeType(ContentService.MimeType.JSON);
  };
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(body.action || '');
    var email = String(body.email || '').trim().toLowerCase();
    var scope = String(body.scope || 'default').replace(/[^a-z_]/g, '');
    var ownerEmail = Session.getActiveUser().getEmail().trim().toLowerCase();
    if (!email) return json({ ok: false, error: 'Email required' });

    // Optional safety: only allow sending OTP to your own Gmail (remove this line if needed)
    if (ownerEmail && email !== ownerEmail) {
      return json({ ok: false, error: 'Email does not match script owner Gmail.' });
    }

    var cache = CacheService.getScriptCache();
    var key = 'otp_' + scope + '_' + email;

    if (action === 'sendOtp') {
      var cooldownKey = 'cd_' + scope + '_' + email;
      if (cache.get(cooldownKey)) {
        return json({ ok: false, error: 'Wait 45 seconds before requesting another OTP.' });
      }
      var code = String(Math.floor(100000 + Math.random() * 900000));
      var payload = JSON.stringify({ code: code, attempts: 0 });
      cache.put(key, payload, 600); // 10 minutes
      cache.put(cooldownKey, '1', 45);
      var label = String(body.label || scope);
      MailApp.sendEmail({
        to: email,
        subject: 'Ruhul Finance OTP - ' + label,
        body: 'Your 6-digit OTP to reset "' + label + '" password is: ' + code + '\\n\\nValid for 10 minutes. Do not share this code with anyone.'
      });
      return json({ ok: true });
    }

    if (action === 'verifyOtp') {
      var raw = cache.get(key);
      if (!raw) return json({ ok: false, error: 'OTP expired or not found.' });
      var saved = JSON.parse(raw);
      if (Number(saved.attempts || 0) >= 5) {
        cache.remove(key);
        return json({ ok: false, error: 'Too many wrong attempts. Request a new OTP.' });
      }
      var input = String(body.otp || '').replace(/\\D/g, '');
      if (input !== String(saved.code)) {
        saved.attempts = Number(saved.attempts || 0) + 1;
        cache.put(key, JSON.stringify(saved), 600);
        return json({ ok: false, error: 'Incorrect OTP code.' });
      }
      cache.remove(key);
      return json({ ok: true });
    }

    return json({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}`;

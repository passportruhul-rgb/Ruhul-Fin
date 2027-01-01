import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Mail, ShieldCheck } from 'lucide-react';
import {
  GOOGLE_APPS_SCRIPT_OTP_TEMPLATE,
  OTP_SCOPE_LABELS,
  OtpResetScope,
  isValidAppsScriptUrl,
  sendEmailOtp,
  verifyEmailOtp,
} from '../utils/emailOtp';

interface EmailOtpResetPanelProps {
  scope: OtpResetScope;
  defaultEmail: string;
  webhookUrl?: string;
  isBn: boolean;
  onSaveWebhookUrl: (url: string) => void;
  onCompleteReset: (newPassword: string) => Promise<string | null>;
  onCancel: () => void;
  /** Optional fallback button (e.g. Firebase reset link for main login) */
  fallbackLabel?: string;
  onFallback?: () => void;
}

export const EmailOtpResetPanel: React.FC<EmailOtpResetPanelProps> = ({
  scope,
  defaultEmail,
  webhookUrl = '',
  isBn,
  onSaveWebhookUrl,
  onCompleteReset,
  onCancel,
  fallbackLabel,
  onFallback,
}) => {
  const scopeLabel = isBn ? OTP_SCOPE_LABELS[scope].bn : OTP_SCOPE_LABELS[scope].en;
  const hasValidWebhook = isValidAppsScriptUrl(webhookUrl);

  const [step, setStep] = useState<'send' | 'verify' | 'new_password'>('send');
  const [email, setEmail] = useState(defaultEmail);
  const [otpInput, setOtpInput] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Quick setup state when Apps Script URL is missing
  const [showSetup, setShowSetup] = useState(!hasValidWebhook);
  const [draftUrl, setDraftUrl] = useState(webhookUrl);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    setDraftUrl(webhookUrl);
    if (isValidAppsScriptUrl(webhookUrl)) {
      setShowSetup(false);
    }
  }, [webhookUrl]);

  const inputClass =
    'min-h-[40px] w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100';

  const handleSaveUrl = () => {
    setError('');
    if (!isValidAppsScriptUrl(draftUrl)) {
      setError(
        isBn
          ? 'সঠিক Google Apps Script লিংক দিন (https://script.google.com/macros/s/.../exec)।'
          : 'Enter a valid Google Apps Script URL (https://script.google.com/macros/s/.../exec).'
      );
      return;
    }
    onSaveWebhookUrl(draftUrl.trim());
    setShowSetup(false);
    setInfo(isBn ? 'OTP ইমেইল লিংক সেভ হয়েছে। এখন OTP পাঠান।' : 'OTP script URL saved. You can send an OTP now.');
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_OTP_TEMPLATE);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSendOtp = async () => {
    setError('');
    setInfo('');
    if (!hasValidWebhook) {
      setShowSetup(true);
      setError(
        isBn
          ? 'আগে নিচের ফ্রি Google Apps Script লিংকটি সেটআপ করে সেভ করুন।'
          : 'Please save your free Google Apps Script URL below first.'
      );
      return;
    }
    setBusy(true);
    const res = await sendEmailOtp({
      webhookUrl,
      email,
      scope,
      isBn,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || (isBn ? 'OTP পাঠানো যায়নি।' : 'Could not send OTP.'));
      return;
    }
    setStep('verify');
    setOtpInput('');
    setCooldown(45);
    setInfo(
      isBn
        ? `${email.trim()} ঠিকানায় ৬-সংখ্যার OTP পাঠানো হয়েছে (ইনবক্স/স্প্যাম দেখুন)।`
        : `A 6-digit OTP was sent to ${email.trim()} (check Inbox or Spam).`
    );
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    const res = await verifyEmailOtp({
      webhookUrl,
      email,
      scope,
      otp: otpInput,
      isBn,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || (isBn ? 'OTP সঠিক নয়।' : 'Incorrect OTP.'));
      return;
    }
    setStep('new_password');
    setNewPwd('');
    setConfirmPwd('');
    setInfo(
      isBn
        ? `OTP যাচাই সফল! এখন "${scopeLabel}"-এর নতুন পাসওয়ার্ড দিন।`
        : `OTP verified! Enter a new password for ${scopeLabel}.`
    );
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const minLen = scope === 'main_login' ? 6 : 4;
    if (newPwd.trim().length < minLen) {
      setError(
        isBn
          ? `নতুন পাসওয়ার্ড কমপক্ষে ${minLen} অক্ষরের হতে হবে।`
          : `New password must be at least ${minLen} characters.`
      );
      return;
    }
    if (newPwd.trim() !== confirmPwd.trim()) {
      setError(isBn ? 'দুইবার দেওয়া পাসওয়ার্ড মেলেনি।' : 'Password confirmation does not match.');
      return;
    }
    setBusy(true);
    const errMsg = await onCompleteReset(newPwd.trim());
    setBusy(false);
    if (errMsg) {
      setError(errMsg);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-neutral-50/80 p-3.5 dark:border-emerald-900/60 dark:bg-[#0D1612]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Mail className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            {isBn ? `${scopeLabel} — OTP পাসওয়ার্ড রিসেট` : `${scopeLabel} — OTP Password Reset`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSetup((p) => !p)}
          className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-400"
        >
          {showSetup
            ? isBn
              ? 'সেটআপ লুকান'
              : 'Hide Setup'
            : hasValidWebhook
              ? isBn
                ? 'OTP লিংক বদলান'
                : 'Edit OTP Script'
              : isBn
                ? 'ফ্রি OTP সেটআপ'
                : 'Setup Free OTP'}
        </button>
      </div>

      {info && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{info}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Optional compact Apps Script setup drawer */}
      {showSetup && (
        <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] text-neutral-700 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-neutral-300">
          <p className="font-semibold text-sky-900 dark:text-sky-200">
            {isBn
              ? 'ফ্রি ইমেইল OTP সেটআপ (১ বার করলেই হবে, কোনো চার্জ নেই)'
              : 'One-time Free Email OTP Setup (100% Free, No Card)'}
          </p>
          <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
            <li>
              {isBn
                ? 'script.google.com খুলে "New project" তৈরি করুন।'
                : 'Open script.google.com and create a New Project.'}
            </li>
            <li>
              {isBn
                ? 'নিচের কোড কপি করে পুরানো কোড মুছে পেস্ট করুন।'
                : 'Copy the script below and replace the default code.'}
            </li>
            <li>
              {isBn
                ? 'Deploy → New deployment → Web app → Execute as: Me, Access: Anyone → Deploy।'
                : 'Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.'}
            </li>
            <li>
              {isBn
                ? 'প্রাপ্ত Web app URL টি নিচে পেস্ট করে সেভ করুন।'
                : 'Paste the Web app URL below and click Save.'}
            </li>
          </ol>
          <button
            type="button"
            onClick={() => void handleCopyScript()}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-2.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-[#121D18] dark:text-sky-300"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span>
              {copiedCode
                ? isBn
                  ? 'কোড কপি হয়েছে!'
                  : 'Script Copied!'
                : isBn
                  ? 'Apps Script কোড কপি করুন'
                  : 'Copy Apps Script Code'}
            </span>
          </button>
          <div className="flex gap-2">
            <input
              type="url"
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className={inputClass}
            />
            <button
              type="button"
              onClick={handleSaveUrl}
              className="min-h-[40px] shrink-0 rounded-xl bg-sky-700 px-3.5 text-[11px] font-semibold text-white hover:bg-sky-800"
            >
              {isBn ? 'সেভ' : 'Save'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 1: SEND OTP */}
      {step === 'send' && (
        <div className="space-y-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
              {isBn ? 'যে ইমেইলে OTP যাবে' : 'Email for OTP'}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@gmail.com"
              className={inputClass}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSendOtp()}
              className="min-h-[38px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
            >
              {busy ? (isBn ? 'পাঠানো হচ্ছে...' : 'Sending...') : isBn ? 'OTP পাঠান' : 'Send OTP'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[38px] px-3 text-xs font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: ENTER OTP */}
      {step === 'verify' && (
        <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
              {isBn ? 'ইমেইলে আসা ৬-সংখ্যার OTP কোডটি লিখুন' : 'Enter the 6-digit OTP from email'}
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className={`${inputClass} text-center font-mono text-base tracking-[0.35em]`}
              required
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
            >
              {busy ? (isBn ? 'যাচাই হচ্ছে...' : 'Verifying...') : isBn ? 'OTP যাচাই করুন' : 'Verify OTP'}
            </button>
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void handleSendOtp()}
              className="min-h-[38px] rounded-xl border border-neutral-200 bg-white px-3 text-[11px] font-semibold text-neutral-700 disabled:opacity-50 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200"
            >
              {cooldown > 0
                ? isBn
                  ? `পুনরায় (${cooldown}s)`
                  : `Resend (${cooldown}s)`
                : isBn
                  ? 'আবার OTP পাঠান'
                  : 'Resend OTP'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[38px] px-2 text-xs font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: NEW PASSWORD */}
      {step === 'new_password' && (
        <form onSubmit={(e) => void handleSaveNewPassword(e)} className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? `নতুন ${scopeLabel} পাসওয়ার্ড` : `New ${scopeLabel} Password`}
              </label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className={`${inputClass} pr-9`}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((p) => !p)}
                  aria-label="Toggle password"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'পুনরায় দিন' : 'Confirm Password'}
              </label>
              <input
                type={showPwd ? 'text' : 'password'}
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                className={inputClass}
                required
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
            >
              {busy
                ? isBn
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : isBn
                  ? 'নতুন পাসওয়ার্ড সেভ করুন'
                  : 'Save New Password'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[38px] px-2 text-xs font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      {fallbackLabel && onFallback && (
        <div className="border-t border-neutral-200/80 pt-2 dark:border-neutral-800">
          <button
            type="button"
            onClick={onFallback}
            className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-400"
          >
            {fallbackLabel}
          </button>
        </div>
      )}
    </div>
  );
};

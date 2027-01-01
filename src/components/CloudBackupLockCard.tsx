import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, RotateCcw, ShieldCheck, Unlock } from 'lucide-react';
import { AppSettings } from '../types/finance';
import { hashEditPin, verifyEditPin } from '../utils/editLock';
import { EmailOtpResetPanel } from './EmailOtpResetPanel';

interface CloudBackupLockCardProps {
  settings: AppSettings;
  isBn: boolean;
  userEmail: string;
  isUnlocked: boolean;
  onUnlockedChange: (unlocked: boolean) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

export const CloudBackupLockCard: React.FC<CloudBackupLockCardProps> = ({
  settings,
  isBn,
  userEmail,
  isUnlocked,
  onUnlockedChange,
  onUpdateSettings,
}) => {
  const hasPassword = Boolean(settings.backupLockPinHash && settings.backupLockPinSalt);
  const [mode, setMode] = useState<'idle' | 'setup' | 'change' | 'reset_otp'>('idle');
  const [pwdInput, setPwdInput] = useState('');
  const [currentInput, setCurrentInput] = useState('');
  const [newInput, setNewInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Auto-lock Cloud Backup when app backgrounds or closes
  useEffect(() => {
    const lock = () => {
      onUnlockedChange(false);
      setPwdInput('');
      setCurrentInput('');
      setNewInput('');
      setConfirmInput('');
      setMode('idle');
      setError('');
    };
    const onVis = () => {
      if (document.hidden) lock();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', lock);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', lock);
    };
  }, [onUnlockedChange]);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((prev) => (prev === msg ? '' : prev)), 3500);
  };

  const inputClass =
    'min-h-[38px] w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100';

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!pwdInput.trim()) return;
    setBusy(true);
    try {
      const ok = await verifyEditPin(
        pwdInput.trim(),
        settings.backupLockPinHash,
        settings.backupLockPinSalt
      );
      if (!ok) {
        setError(
          isBn
            ? 'ক্লাউড ব্যাকআপ পাসওয়ার্ড সঠিক নয়।'
            : 'Incorrect Cloud Backup password.'
        );
        return;
      }
      setPwdInput('');
      onUnlockedChange(true);
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextPwd = newInput.trim();
    if (nextPwd.length < 4) {
      setError(
        isBn ? 'কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।' : 'Password must be at least 4 characters.'
      );
      return;
    }
    if (nextPwd !== confirmInput.trim()) {
      setError(isBn ? 'দুইবার দেওয়া পাসওয়ার্ড মেলেনি।' : 'Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const { hash, salt } = await hashEditPin(nextPwd);
      onUpdateSettings({ backupLockPinHash: hash, backupLockPinSalt: salt });
      setNewInput('');
      setConfirmInput('');
      setMode('idle');
      onUnlockedChange(true);
      flash(
        isBn
          ? 'ক্লাউড ব্যাকআপের আলাদা পাসওয়ার্ড সেট হয়েছে।'
          : 'Cloud Backup password has been set.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const ok = await verifyEditPin(
        currentInput.trim(),
        settings.backupLockPinHash,
        settings.backupLockPinSalt
      );
      if (!ok) {
        setError(isBn ? 'বর্তমান পাসওয়ার্ড সঠিক নয়।' : 'Current password is incorrect.');
        return;
      }
      const nextPwd = newInput.trim();
      if (nextPwd.length < 4) {
        setError(
          isBn ? 'নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' : 'Minimum 4 characters required.'
        );
        return;
      }
      if (nextPwd !== confirmInput.trim()) {
        setError(isBn ? 'দুইবার দেওয়া পাসওয়ার্ড মেলেনি।' : 'Passwords do not match.');
        return;
      }
      const { hash, salt } = await hashEditPin(nextPwd);
      onUpdateSettings({ backupLockPinHash: hash, backupLockPinSalt: salt });
      setCurrentInput('');
      setNewInput('');
      setConfirmInput('');
      setMode('idle');
      flash(
        isBn
          ? 'ক্লাউড ব্যাকআপ পাসওয়ার্ড আপডেট হয়েছে।'
          : 'Cloud Backup password updated.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-2.5 rounded-xl border border-neutral-200/80 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-[#0D1612]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
          {!hasPassword || isUnlocked ? (
            <Unlock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          )}
          <span>
            {isBn ? 'ক্লাউড ব্যাকআপ পাসওয়ার্ড (আলাদা লক)' : 'Cloud Backup Password'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!hasPassword && mode === 'idle' && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('setup');
              }}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              {isBn ? 'পাসওয়ার্ড সেট করুন' : 'Set Password'}
            </button>
          )}
          {hasPassword && isUnlocked && mode === 'idle' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('change');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200"
              >
                <KeyRound className="h-3 w-3" />
                <span>{isBn ? 'বদলান' : 'Change'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUnlockedChange(false);
                  setMode('idle');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <Lock className="h-3 w-3" />
                <span>{isBn ? 'লক করুন' : 'Lock'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </p>
      )}

      {hasPassword && !isUnlocked && mode === 'idle' && (
        <form onSubmit={(e) => void handleUnlock(e)} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="password"
              value={pwdInput}
              onChange={(e) => setPwdInput(e.target.value)}
              placeholder={
                isBn ? 'ব্যাকআপ/রিস্টোর খুলতে পাসওয়ার্ড দিন' : 'Enter backup password to unlock'
              }
              className={inputClass}
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] shrink-0 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
            >
              {isBn ? 'খুলুন' : 'Unlock'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setMode('reset_otp');
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{isBn ? 'পাসওয়ার্ড ভুলে গেছেন? OTP দিয়ে রিসেট' : 'Forgot? Reset via OTP'}</span>
          </button>
        </form>
      )}

      {mode === 'setup' && (
        <form onSubmit={(e) => void handleSetup(e)} className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="password"
              value={newInput}
              onChange={(e) => setNewInput(e.target.value)}
              placeholder={isBn ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৪)' : 'New password (min 4)'}
              className={inputClass}
              required
            />
            <input
              type="password"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder={isBn ? 'পুনরায় পাসওয়ার্ড' : 'Confirm password'}
              className={inputClass}
              required
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[36px] rounded-xl bg-emerald-700 px-4 text-[11px] font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              {isBn ? 'সেট করুন' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setMode('idle')}
              className="text-[11px] font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      {mode === 'change' && (
        <form onSubmit={(e) => void handleChange(e)} className="space-y-2">
          <input
            type="password"
            value={currentInput}
            onChange={(e) => setCurrentInput(e.target.value)}
            placeholder={isBn ? 'বর্তমান ব্যাকআপ পাসওয়ার্ড' : 'Current backup password'}
            className={inputClass}
            required
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="password"
              value={newInput}
              onChange={(e) => setNewInput(e.target.value)}
              placeholder={isBn ? 'নতুন পাসওয়ার্ড' : 'New password'}
              className={inputClass}
              required
            />
            <input
              type="password"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder={isBn ? 'পুনরায় নতুন পাসওয়ার্ড' : 'Confirm new password'}
              className={inputClass}
              required
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[36px] rounded-xl bg-emerald-700 px-4 text-[11px] font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              {isBn ? 'আপডেট' : 'Update'}
            </button>
            <button
              type="button"
              onClick={() => setMode('idle')}
              className="text-[11px] font-medium text-neutral-500"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      {mode === 'reset_otp' && (
        <EmailOtpResetPanel
          scope="cloud_backup"
          defaultEmail={settings.notesRecoveryEmail || userEmail || ''}
          webhookUrl={settings.otpWebhookUrl}
          isBn={isBn}
          onSaveWebhookUrl={(url) => onUpdateSettings({ otpWebhookUrl: url })}
          onCompleteReset={async (nextPwd) => {
            try {
              const { hash, salt } = await hashEditPin(nextPwd);
              onUpdateSettings({ backupLockPinHash: hash, backupLockPinSalt: salt });
              setMode('idle');
              onUnlockedChange(true);
              flash(
                isBn
                  ? 'ক্লাউড ব্যাকআপ পাসওয়ার্ড OTP দিয়ে রিসেট হয়েছে।'
                  : 'Cloud Backup password reset via OTP.'
              );
              return null;
            } catch {
              return isBn ? 'পাসওয়ার্ড সেভ করা যায়নি।' : 'Could not save new password.';
            }
          }}
          onCancel={() => setMode('idle')}
        />
      )}
    </div>
  );
};

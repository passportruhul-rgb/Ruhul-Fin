import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Smartphone,
  Sun,
  User,
} from 'lucide-react';
import { auth, FIREBASE_AUTH_PROVIDERS_URL, googleProvider } from '../firebase/config';
import { Language, ThemeMode } from '../types/finance';

type AuthMode = 'login' | 'signup' | 'reset';

interface AuthScreenProps {
  language: Language;
  theme: ThemeMode;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onAuthenticated: () => void;
  onUseOffline: () => void;
}

function getAuthErrorMessage(err: unknown, language: Language): { text: string; needsProviderEnable?: boolean } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  if (code === 'auth/operation-not-allowed') {
    return {
      needsProviderEnable: true,
      text:
        language === 'bn'
          ? 'Firebase Console-এ Email/Password সাইন-ইন পদ্ধতি এখনো চালু করা হয়নি। নিচের লিংক থেকে চালু করুন অথবা আপাতত Google দিয়ে লগইন করুন।'
          : 'Email/Password sign-in is not yet enabled in Firebase Console. Enable it using the link below, or sign in with Google right now.',
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      text:
        language === 'bn'
          ? 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Invalid email or password. Please check your details and try again.',
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      text:
        language === 'bn'
          ? 'এই ইমেইল দিয়ে আগেই একাউন্ট খোলা হয়েছে। লগইন করুন অথবা পাসওয়ার্ড রিসেট করুন।'
          : 'An account with this email already exists. Please sign in or reset your password.',
    };
  }
  if (code === 'auth/weak-password') {
    return {
      text:
        language === 'bn'
          ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
          : 'Password must be at least 6 characters long.',
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      text:
        language === 'bn'
          ? 'সঠিক ইমেইল/জিমেইল ঠিকানা লিখুন।'
          : 'Please enter a valid Gmail or email address.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      text:
        language === 'bn'
          ? 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।'
          : 'Too many attempts. Please wait a moment and try again.',
    };
  }
  if (code === 'auth/popup-closed-by-user') {
    return {
      text: language === 'bn' ? 'সাইন-ইন উইন্ডো বন্ধ করা হয়েছে।' : 'Sign-in popup was closed.',
    };
  }
  return {
    text: err instanceof Error ? err.message : 'Authentication failed. Please try again.',
  };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onAuthenticated,
  onUseOffline,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const isBn = language === 'bn';

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setSuccessMsg('');
    setNeedsProviderEnable(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setNeedsProviderEnable(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg(isBn ? 'আপনার Gmail ঠিকানা লিখুন।' : 'Please enter your Gmail address.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        onAuthenticated();
      } else if (mode === 'signup') {
        if (username.trim().length < 2) {
          setErrorMsg(isBn ? 'কমপক্ষে ২ অক্ষরের ইউজারনেম দিন।' : 'Username must be at least 2 characters.');
          setBusy(false);
          return;
        }
        if (password.length < 6) {
          setErrorMsg(isBn ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg(isBn ? 'দুইটি পাসওয়ার্ড এক হয়নি।' : 'Passwords do not match.');
          setBusy(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: username.trim() });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Verification email is optional and should not block account creation
        }
        onAuthenticated();
      } else {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setSuccessMsg(
          isBn
            ? `${trimmedEmail} ঠিকানায় পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। আপনার Gmail Inbox অথবা Spam ফোল্ডার চেক করুন।`
            : `Password reset link sent to ${trimmedEmail}. Please check your Gmail Inbox or Spam folder.`
        );
      }
    } catch (err) {
      const parsed = getAuthErrorMessage(err, language);
      setErrorMsg(parsed.text);
      setNeedsProviderEnable(Boolean(parsed.needsProviderEnable));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setNeedsProviderEnable(false);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onAuthenticated();
    } catch (err) {
      const parsed = getAuthErrorMessage(err, language);
      setErrorMsg(parsed.text);
      setNeedsProviderEnable(Boolean(parsed.needsProviderEnable));
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'min-h-[48px] w-full rounded-xl border border-neutral-200 bg-white pl-10 pr-4 text-sm text-neutral-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100';

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F8F7] text-[#0F1F18] dark:bg-[#0A110E] dark:text-[#EDF4F0]">
      {/* Minimal top strip */}
      <div className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2.5">
          <img
            src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
            alt="Ruhul Finance logo"
            className="h-9 w-9 rounded-full object-cover object-top ring-2 ring-emerald-700/15"
          />
          <span className="font-display text-lg font-bold tracking-tight text-emerald-800 dark:text-emerald-400">
            {isBn ? 'রুহুল ফাইন্যান্স' : 'Ruhul Finance'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="flex min-h-[38px] items-center rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-200"
          >
            {isBn ? 'English' : 'বাংলা'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-200"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Centered auth card */}
      <div className="flex flex-1 items-center justify-center px-4 pb-12 pt-4">
        <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-[#121D18] sm:p-8">
          {/* Header */}
          <div className="mb-6">
            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{isBn ? 'লগইনে ফিরে যান' : 'Back to Sign In'}</span>
              </button>
            )}
            <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
              {mode === 'login'
                ? isBn
                  ? 'স্বাগতম'
                  : 'Sign in to your account'
                : mode === 'signup'
                  ? isBn
                    ? 'নতুন একাউন্ট তৈরি করুন'
                    : 'Create your account'
                  : isBn
                    ? 'Gmail দিয়ে পাসওয়ার্ড রিসেট'
                    : 'Reset password via Gmail'}
            </h1>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">
              {mode === 'login'
                ? isBn
                  ? 'আপনার ব্যক্তিগত SAR ও BDT হিসাব নিরাপদে পরিচালনা করুন'
                  : 'Access your private SAR & BDT accounts from any device'
                : mode === 'signup'
                  ? isBn
                    ? 'ইউজারনেম, Gmail ও পাসওয়ার্ড দিয়ে নিরাপদ একাউন্ট খুলুন'
                    : 'Register with a username, Gmail address, and password'
                  : isBn
                    ? 'আপনার নিবন্ধিত Gmail ঠিকানা দিন, আমরা রিসেট লিংক পাঠিয়ে দেব'
                    : 'Enter your registered Gmail address to receive a password reset link'}
            </p>
          </div>

          {/* Mode tabs (Sign In / Sign Up) */}
          {mode !== 'reset' && (
            <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/80">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {isBn ? 'লগইন' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'signup'
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {isBn ? 'সাইন আপ' : 'Create Account'}
              </button>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {isBn ? 'ইউজারনেম (নাম)' : 'Username / Full Name'}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={isBn ? 'যেমন: Ruhul Amin' : 'e.g. Ruhul Amin'}
                    className={inputClass}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'ইমেইল / Gmail ঠিকানা' : 'Email / Gmail Address'}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className={inputClass}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    {isBn ? 'পাসওয়ার্ড' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
                    >
                      {isBn ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?'}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputClass} pr-11`}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {isBn ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm Password'}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputClass}
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="space-y-2 rounded-xl bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                {needsProviderEnable && (
                  <a
                    href={FIREBASE_AUTH_PROVIDERS_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-rose-900 dark:hover:text-rose-100"
                  >
                    <span>
                      {isBn
                        ? 'Firebase Console-এ Email/Password চালু করুন'
                        : 'Open Firebase Authentication Providers'}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-[48px] w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {busy
                ? isBn
                  ? 'অপেক্ষা করুন...'
                  : 'Please wait...'
                : mode === 'login'
                  ? isBn
                    ? 'লগইন করুন'
                    : 'Sign In'
                  : mode === 'signup'
                    ? isBn
                      ? 'একাউন্ট তৈরি করুন'
                      : 'Create Account'
                    : isBn
                      ? 'রিসেট লিংক পাঠান'
                      : 'Send Reset Link'}
            </button>
          </form>

          {/* Divider + Google Sign-In */}
          {mode !== 'reset' && (
            <>
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
                <span className="text-xs font-medium text-neutral-400">
                  {isBn ? 'অথবা' : 'OR'}
                </span>
                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-neutral-200 bg-white text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>{isBn ? 'Google দিয়ে লগইন করুন' : 'Continue with Google'}</span>
              </button>

              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onUseOffline}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100/80 disabled:opacity-60 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>
                    {isBn
                      ? 'অফলাইনে ব্যবহার করুন (ফোনেই সেভ)'
                      : 'Use Offline (Save on Phone)'}
                  </span>
                </button>
                <p className="text-center text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  {isBn
                    ? 'লগইন বা ইন্টারনেট লাগবে না। ডাটা আপনার ফোনেই থাকবে; সেটিংস থেকে যেকোনো সময় Google Drive-এ ব্যাকাপ ও রিস্টোর করা যাবে।'
                    : 'No login or internet needed. Data stays on your phone, with free Google Drive backup & restore in Settings.'}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  RefreshCw,
  Share2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  auth,
  createUserWithEmailAndPassword,
  FIREBASE_PROJECT_ID,
  sendEmailVerification,
  signInWithEmailAndPassword,
  updateProfile,
} from '../firebase';
import { useCasino } from '../context/CasinoContext';
import { useTranslator } from '../i18n/translations';
import { LanguageCode } from '../types/casino';
import {
  DEFAULT_LIVE_BACKEND_URL,
  getApiBaseUrl,
  getApiUrl,
  getFallbackBackendApiUrl,
  getPublicAppUrl,
  isOfficialPublicHost,
  OFFICIAL_DOMAINS,
} from '../utils/appUrls';
import { casinoSound } from '../utils/sound';
import { PWAInstallButton } from './PWAInstallButton';
import { WorldWinLogo } from './WorldWinLogo';

type EmailSubMode = 'signup' | 'login';
type EmailVerifyMethod = 'otp' | 'firebase_link';

const OTP_CHALLENGE_STORAGE_KEY = 'worldwin_email_otp_challenge';

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47c-.28 1.5-1.13 2.77-2.41 3.62v3h3.9c2.28-2.1 3.53-5.2 3.53-8.86z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.9-3c-1.07.72-2.45 1.15-4.04 1.15-3.11 0-5.75-2.1-6.69-4.93H1.28v3.09C3.26 21.33 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.31 14.31A7.18 7.18 0 0 1 4.93 12c0-.8.14-1.58.38-2.31V6.6H1.28A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4.03-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.67 1.28 6.6l4.03 3.09c.94-2.83 3.58-4.94 6.69-4.94z"
    />
  </svg>
);

const getPasswordStrength = (pw: string): number => {
  if (!pw) return 0;
  let score = 1;
  if (pw.length >= 6) score = 2;
  if (pw.length >= 8 && (/[A-Z]/.test(pw) || /\d/.test(pw))) score = 3;
  if (pw.length >= 8 && /[a-zA-Z]/.test(pw) && /\d/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score = 4;
  return score;
};

export const SignInGate: React.FC = () => {
  const {
    language,
    setLanguage,
    firebaseUser,
    awaitingEmailVerification,
    refreshEmailVerification,
    loginWithGoogle,
    logout,
    notifyToast,
  } = useCasino();

  const t = useTranslator(language);

  // --- Email OTP & Link Verification State ---
  const [emailSubMode, setEmailSubMode] = useState<EmailSubMode>('signup');
  const [emailVerifyMethod, setEmailVerifyMethod] = useState<EmailVerifyMethod>('otp');
  const [emailInput, setEmailInput] = useState('');
  const [codeSentToEmail, setCodeSentToEmail] = useState('');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailChallengeToken, setEmailChallengeToken] = useState('');
  const [otpApiBase, setOtpApiBase] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [showAgreementModal, setShowAgreementModal] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [emailConfigHelp, setEmailConfigHelp] = useState(false);
  const [emailProviderDisabledHelp, setEmailProviderDisabledHelp] = useState(false);

  const [unauthorizedDomainHelp, setUnauthorizedDomainHelp] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedOfficialUrl, setCopiedOfficialUrl] = useState<string | null>(null);

  // --- Shared UI State ---
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Restore active OTP challenge if mobile browser refreshed while user checked Gmail app
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.sessionStorage.getItem(OTP_CHALLENGE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        email?: string;
        challengeToken?: string;
        apiBase?: string;
        ts?: number;
      };
      if (
        parsed?.email &&
        parsed?.challengeToken &&
        typeof parsed.ts === 'number' &&
        Date.now() - parsed.ts < 10 * 60 * 1000
      ) {
        setEmailInput(parsed.email);
        setCodeSentToEmail(parsed.email);
        setEmailChallengeToken(parsed.challengeToken);
        setOtpApiBase(typeof parsed.apiBase === 'string' ? parsed.apiBase : '');
      } else {
        window.sessionStorage.removeItem(OTP_CHALLENGE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  // Automatically check Firebase email verification status while awaiting inbox link click
  useEffect(() => {
    if (!awaitingEmailVerification) return;
    const interval = window.setInterval(() => {
      refreshEmailVerification(true).catch(() => {});
    }, 3500);
    return () => window.clearInterval(interval);
  }, [awaitingEmailVerification, refreshEmailVerification]);

  const clearAlerts = () => {
    setErrorMsg(null);
    setUnauthorizedDomainHelp(false);
    setEmailConfigHelp(false);
    setEmailProviderDisabledHelp(false);
  };

  const postAuthJson = async (
    path: string,
    body: Record<string, unknown>,
    preferredBase?: string
  ): Promise<{ resp: Response; usedBase: string }> => {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const primaryBase = preferredBase !== undefined ? preferredBase : getApiBaseUrl();
    const primaryUrl = primaryBase ? `${primaryBase}${normalizedPath}` : getApiUrl(normalizedPath);
    const fallbackUrl = getFallbackBackendApiUrl(normalizedPath);
    const canTryFallback =
      fallbackUrl !== primaryUrl &&
      Boolean(DEFAULT_LIVE_BACKEND_URL) &&
      currentOrigin !== DEFAULT_LIVE_BACKEND_URL;

    const tryPostWithRetry = async (url: string): Promise<Response | null> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (resp.status !== 502 && resp.status !== 504) {
            return resp;
          }
        } catch {
          // Retry once on transient mobile network drop or cold start
        }
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 650));
        }
      }
      return null;
    };

    const primaryResp = await tryPostWithRetry(primaryUrl);
    if (primaryResp) {
      const primaryType = primaryResp.headers.get('content-type') || '';
      const isJson = primaryType.includes('application/json');
      let shouldFallbackForMissingConfig = false;
      if (!primaryResp.ok && primaryResp.status >= 500 && isJson && canTryFallback) {
        const cloned = primaryResp.clone();
        const errBody = (await cloned.json().catch(() => ({}))) as { needsEmailConfig?: boolean };
        if (errBody?.needsEmailConfig) {
          shouldFallbackForMissingConfig = true;
        }
      }
      if (!shouldFallbackForMissingConfig && (primaryResp.ok || isJson || !canTryFallback)) {
        return { resp: primaryResp, usedBase: primaryBase };
      }
    }

    if (canTryFallback) {
      const fallbackResp = await tryPostWithRetry(fallbackUrl);
      if (fallbackResp) {
        const fallbackType = fallbackResp.headers.get('content-type') || '';
        if (fallbackResp.ok || fallbackType.includes('application/json')) {
          return { resp: fallbackResp, usedBase: DEFAULT_LIVE_BACKEND_URL };
        }
      }
    }

    if (primaryResp) {
      return { resp: primaryResp, usedBase: primaryBase };
    }
    throw new Error('Network error');
  };

  // --- Email OTP Handlers ---
  const requestEmailCode = async () => {
    clearAlerts();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 120) {
      setErrorMsg('Please enter a valid Gmail / Email address.');
      return;
    }

    setSendingCode(true);
    casinoSound.playChip();
    try {
      const { resp, usedBase } = await postAuthJson('/api/auth/email/send-otp', { email: cleanEmail });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (data?.resendSandboxRestricted || data?.needsEmailConfig || resp.status >= 500 || !data?.error) {
          setEmailConfigHelp(true);
          setErrorMsg(
            data?.error ||
              (isOfficialPublicHost()
                ? 'Email sender SMTP is not configured on this Vercel host yet. Add SMTP_HOST, SMTP_USER, and SMTP_PASS in Vercel Environment Variables and redeploy.'
                : 'Email code server is temporarily busy. Please tap Send Code again.')
          );
          return;
        }
        setErrorMsg(data.error);
        return;
      }

      const token = typeof data?.challengeToken === 'string' ? data.challengeToken : '';
      setEmailChallengeToken(token);
      setOtpApiBase(usedBase);
      setCodeSentToEmail(cleanEmail);
      setResendCooldown(45);
      if (typeof window !== 'undefined' && token) {
        try {
          window.sessionStorage.setItem(
            OTP_CHALLENGE_STORAGE_KEY,
            JSON.stringify({ email: cleanEmail, challengeToken: token, apiBase: usedBase, ts: Date.now() })
          );
        } catch {
          // Ignore storage error
        }
      }
      notifyToast(`Code sent to ${cleanEmail}! Check Gmail & enter it below.`, 'green');
    } catch {
      setEmailConfigHelp(isOfficialPublicHost());
      setErrorMsg(
        isOfficialPublicHost()
          ? 'Could not reach email code server. Please check your internet connection or Vercel SMTP settings.'
          : 'Could not reach email code server. Please check your internet connection and tap Send Code again.'
      );
    } finally {
      setSendingCode(false);
    }
  };

  const handlePasteOtpCode = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const digits = text.replace(/[^\d]/g, '').slice(0, 6);
      if (digits.length > 0) {
        setEmailOtpCode(digits);
        notifyToast('Code pasted from clipboard!', 'green');
      } else {
        notifyToast('No 6-digit code found in clipboard. Copy code from Gmail first.', 'gold');
      }
    } catch {
      notifyToast('Tap the Verification Code box and paste the 6-digit code from Gmail.', 'gold');
    }
  };

  const handleVerifyEmailAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();

    if (!agreedTerms) {
      setErrorMsg('Please confirm that you are over 18 years old and agree to the User Agreement.');
      return;
    }

    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanCode = emailOtpCode.replace(/[^\d]/g, '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg('Please enter your Gmail / Email address.');
      return;
    }
    if (!emailChallengeToken || codeSentToEmail !== cleanEmail) {
      setErrorMsg('First click "Send Code" next to your Gmail, then enter the 6-digit code sent to your Gmail.');
      return;
    }
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter or paste the 6-digit verification code sent to your Gmail.');
      return;
    }
    if (emailPassword.length < 6) {
      setErrorMsg('Create a password with at least 6 characters for your Game Profile.');
      return;
    }

    setBusy(true);
    try {
      const { resp: verifyResp } = await postAuthJson(
        '/api/auth/email/verify-otp',
        {
          email: cleanEmail,
          code: cleanCode,
          challengeToken: emailChallengeToken,
        },
        otpApiBase
      );
      const verifyData = await verifyResp.json().catch(() => ({}));
      if (!verifyResp.ok || !verifyData?.ok) {
        setErrorMsg(verifyData?.error || 'Invalid or expired verification code.');
        return;
      }

      const defaultName = cleanEmail.split('@')[0].slice(0, 40);
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.removeItem('worldwin_require_email_verify');
          window.sessionStorage.removeItem(OTP_CHALLENGE_STORAGE_KEY);
          window.sessionStorage.removeItem('worldwin_pending_display_name');
        } catch {
          // Ignore storage error
        }
      }

      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, emailPassword);
        if (defaultName) {
          await updateProfile(cred.user, { displayName: defaultName }).catch(() => {});
        }
      } catch (createErr: unknown) {
        const createCode =
          typeof createErr === 'object' && createErr !== null && 'code' in createErr
            ? String((createErr as { code: string }).code)
            : '';
        if (createCode === 'auth/email-already-in-use') {
          await signInWithEmailAndPassword(auth, cleanEmail, emailPassword);
        } else {
          throw createErr;
        }
      }

      casinoSound.playWin();
      notifyToast('Email verified! Opening your Game Profile & +10 Bonus Coins...', 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);
      if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setEmailProviderDisabledHelp(true);
        setErrorMsg('Email/Password sign-in is not yet enabled in your Firebase Console.');
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMsg('This Gmail already has a Game Profile with a different password. Switch to "Login" and enter your password.');
        setEmailSubMode('login');
      } else if (code === 'auth/weak-password') {
        setErrorMsg('Password must be at least 6 characters.');
      } else {
        setErrorMsg(message || 'Could not verify code and open profile.');
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Firebase Built-in Email Verification Link Flow (Zero SMTP/Resend needed) ---
  const handleSendFirebaseEmailVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();

    if (!agreedTerms) {
      setErrorMsg('Please confirm that you are over 18 years old and agree to the User Agreement.');
      return;
    }

    const cleanEmail = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 120) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (emailPassword.length < 6) {
      setErrorMsg('Create a password with at least 6 characters for your Game ID.');
      return;
    }

    setBusy(true);
    casinoSound.playChip();
    const defaultName = cleanEmail.split('@')[0].slice(0, 40);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('worldwin_require_email_verify', cleanEmail);
        window.sessionStorage.removeItem('worldwin_pending_display_name');
      } catch {
        // Ignore storage error
      }
    }

    const sendFirebaseVerificationSafely = async (user: NonNullable<typeof auth.currentUser>) => {
      try {
        await sendEmailVerification(user, {
          url: typeof window !== 'undefined' ? window.location.origin : getPublicAppUrl(),
        });
      } catch (verifyErr: unknown) {
        const vCode =
          typeof verifyErr === 'object' && verifyErr !== null && 'code' in verifyErr
            ? String((verifyErr as { code: string }).code)
            : '';
        if (
          vCode === 'auth/unauthorized-continue-uri' ||
          vCode === 'auth/invalid-continue-uri' ||
          vCode === 'auth/missing-continue-uri'
        ) {
          await sendEmailVerification(user);
          return;
        }
        throw verifyErr;
      }
    };

    try {
      auth.languageCode = language;
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, emailPassword);
      if (defaultName) {
        await updateProfile(cred.user, { displayName: defaultName }).catch(() => {});
      }
      await sendFirebaseVerificationSafely(cred.user);
      setResendCooldown(45);
      notifyToast(`Verification email sent to ${cleanEmail}! Check Inbox & Spam.`, 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);

      if (code === 'auth/email-already-in-use') {
        try {
          const existingCred = await signInWithEmailAndPassword(auth, cleanEmail, emailPassword);
          if (existingCred.user.emailVerified) {
            try {
              window.sessionStorage.removeItem('worldwin_require_email_verify');
            } catch {
              // Ignore
            }
            casinoSound.playWin();
            notifyToast('Email already verified! Welcome back to WORLDWIN!', 'green');
            return;
          }
          await sendFirebaseVerificationSafely(existingCred.user);
          setResendCooldown(45);
          notifyToast(`Verification email re-sent to ${cleanEmail}!`, 'green');
          return;
        } catch {
          try {
            window.sessionStorage.removeItem('worldwin_require_email_verify');
          } catch {
            // Ignore
          }
          setErrorMsg('This email already has an account. Enter your existing password or switch to "Login".');
          setEmailSubMode('login');
          return;
        }
      }

      try {
        window.sessionStorage.removeItem('worldwin_require_email_verify');
      } catch {
        // Ignore
      }

      if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setEmailProviderDisabledHelp(true);
        setErrorMsg('Email/Password sign-in is not yet enabled in your Firebase Console.');
      } else if (code === 'auth/unauthorized-domain') {
        setUnauthorizedDomainHelp(true);
        setErrorMsg('Authorize this domain in Firebase Authentication -> Settings -> Authorized domains.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Too many email requests. Please wait a minute before trying again.');
      } else {
        setErrorMsg(message || 'Could not send Firebase verification email.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResendFirebaseVerificationEmail = async () => {
    if (!auth.currentUser || resendCooldown > 0) return;
    setBusy(true);
    clearAlerts();
    try {
      try {
        await sendEmailVerification(auth.currentUser, {
          url: typeof window !== 'undefined' ? window.location.origin : getPublicAppUrl(),
        });
      } catch (verifyErr: unknown) {
        const vCode =
          typeof verifyErr === 'object' && verifyErr !== null && 'code' in verifyErr
            ? String((verifyErr as { code: string }).code)
            : '';
        if (
          vCode === 'auth/unauthorized-continue-uri' ||
          vCode === 'auth/invalid-continue-uri' ||
          vCode === 'auth/missing-continue-uri'
        ) {
          await sendEmailVerification(auth.currentUser);
        } else {
          throw verifyErr;
        }
      }
      setResendCooldown(45);
      notifyToast(`Verification email resent to ${auth.currentUser.email}!`, 'green');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!emailPassword) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setBusy(true);
    casinoSound.playChip();
    try {
      try {
        window.sessionStorage.removeItem('worldwin_require_email_verify');
      } catch {
        // Ignore
      }
      await signInWithEmailAndPassword(auth, cleanEmail, emailPassword);
      casinoSound.playWin();
      notifyToast('Welcome back to WORLDWIN!', 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);
      if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setEmailProviderDisabledHelp(true);
        setErrorMsg('Email/Password sign-in is not yet enabled in your Firebase Console.');
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setErrorMsg('Incorrect email or password. New members can switch to "Register".');
      } else {
        setErrorMsg(message || 'Could not sign in with Email.');
      }
    } finally {
      setBusy(false);
    }
  };

  const strengthScore = getPasswordStrength(emailPassword);
  const strengthSegmentColor = (idx: number) => {
    if (idx >= strengthScore) return 'bg-[#EAE2CF]';
    if (strengthScore === 1) return 'bg-red-500';
    if (strengthScore === 2) return 'bg-amber-400';
    if (strengthScore === 3) return 'bg-[#D8A444]';
    return 'bg-emerald-500';
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-3 sm:p-6 lg:p-10 bg-[#FAF8F2] text-[#231B12] overflow-x-hidden">
      {/* Warm Ivory + Soft Golden Ambient Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 85% 50% at 50% 0%, rgba(216,164,68,0.22) 0%, rgba(255,255,255,0.96) 50%, #F5EEDF 100%)',
        }}
      />

      {/* Responsive Container: Mobile single-card, Desktop two-column */}
      <div className="relative z-10 w-full max-w-[460px] lg:max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Auth Card (Register / Login + Google below) */}
        <div className="lg:col-span-7 rounded-3xl border border-[#E5D7B7] bg-white shadow-[0_18px_48px_rgba(165,120,34,0.14)] overflow-hidden">
          {/* Compact Top Bar: Brand + Welcome Bonus Note + Language Switcher */}
          <div className="flex items-center justify-between gap-2 px-4 sm:px-6 pt-4 pb-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <WorldWinLogo variant="crown3d" theme="light" size="sm" align="left" showWordmark={false} />
              <div className="min-w-0">
                <div className="font-display font-extrabold text-sm tracking-wide text-[#231706] truncate">
                  {t('appName')}
                </div>
                <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 truncate">
                  <Coins className="w-3.5 h-3.5 text-[#C89328] shrink-0" />
                  <span className="truncate">{t('welcomeBonusTag')}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-0.5 rounded-xl border border-[#E2D4B2] bg-[#FAF8F2] p-1 shrink-0">
              <Globe className="w-3.5 h-3.5 text-[#B8821D] ml-1 shrink-0" />
              {(['en', 'ur', 'hi'] as LanguageCode[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold uppercase transition cursor-pointer ${
                    language === lang
                      ? 'bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] text-[#231706] shadow-xs'
                      : 'text-[#544A3D] hover:bg-white hover:text-[#231706]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>

          {/* Pending Firebase Email Verification Screen */}
          {awaitingEmailVerification && firebaseUser ? (
            <div className="p-5 sm:p-7">
              <div className="rounded-2xl border border-[#DFC78E] bg-[#FAF8F2] p-5 space-y-4 text-center">
                <MailCheck className="w-11 h-11 text-emerald-600 mx-auto" />
                <div className="space-y-1">
                  <h3 className="font-display text-base font-extrabold text-[#231706]">
                    Verify Your Email Inbox
                  </h3>
                  <p className="text-xs text-[#544A3D] leading-relaxed">
                    We sent a verification email to{' '}
                    <strong className="font-mono-num text-[#231706]">{firebaseUser.email}</strong>. Open the email
                    (check Spam if needed), click the verification link, then tap below.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await refreshEmailVerification(false);
                    setBusy(false);
                  }}
                  className="w-full min-h-[48px] py-2.5 rounded-xl bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] font-bold text-sm shadow-[0_6px_18px_rgba(176,120,27,0.28)] cursor-pointer hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{busy ? 'CHECKING...' : "I've Verified — Open Game ID"}</span>
                </button>

                <div className="flex items-center justify-between gap-2 text-xs pt-1">
                  <button
                    type="button"
                    disabled={busy || resendCooldown > 0}
                    onClick={handleResendFirebaseVerificationEmail}
                    className="inline-flex items-center gap-1 font-bold text-[#9A6816] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={logout}
                    className="font-bold text-red-600 hover:underline cursor-pointer"
                  >
                    Change Email
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Clean 2-Tab Navigation Header: Register | Login */}
              <div className="grid grid-cols-2 border-b border-[#EDE3CB] px-4 sm:px-6 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEmailSubMode('signup');
                    clearAlerts();
                  }}
                  className={`min-h-[48px] flex items-center justify-center gap-2 text-sm sm:text-base transition cursor-pointer border-b-[3px] ${
                    emailSubMode === 'signup'
                      ? 'border-[#C89328] text-[#9A6816] font-bold'
                      : 'border-transparent text-[#6E604C] hover:text-[#231706] font-semibold'
                  }`}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>{t('registerTab')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEmailSubMode('login');
                    clearAlerts();
                  }}
                  className={`min-h-[48px] flex items-center justify-center gap-2 text-sm sm:text-base transition cursor-pointer border-b-[3px] ${
                    emailSubMode === 'login'
                      ? 'border-[#C89328] text-[#9A6816] font-bold'
                      : 'border-transparent text-[#6E604C] hover:text-[#231706] font-semibold'
                  }`}
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>{t('loginTab')}</span>
                </button>
              </div>

              {/* Form Content */}
              <div className="p-5 sm:p-7 space-y-4">
                {emailSubMode === 'signup' ? (
                  <form
                    onSubmit={
                      emailVerifyMethod === 'otp'
                        ? handleVerifyEmailAndRegister
                        : handleSendFirebaseEmailVerification
                    }
                    className="space-y-3.5"
                  >
                    <p className="text-xs font-medium text-[#4A3C28]">
                      Gmail / Email Register · 10 Coin Welcome Bonus
                    </p>

                    {/* Gmail Input Row + Send Code (in Code register mode) */}
                    <div className="h-12 rounded-xl border border-[#DFC78E] bg-white focus-within:border-[#B8821D] focus-within:ring-2 focus-within:ring-[#D8A444]/25 flex items-center pl-3.5 pr-1.5 gap-2 transition">
                      <Mail className="w-4 h-4 text-[#B8821D] shrink-0" />
                      <span className="text-red-500 font-bold text-sm leading-none shrink-0">*</span>
                      <input
                        type="email"
                        required
                        maxLength={120}
                        placeholder="Please enter Gmail / Email"
                        value={emailInput}
                        onChange={(e) => {
                          setEmailInput(e.target.value);
                          if (codeSentToEmail && e.target.value.trim().toLowerCase() !== codeSentToEmail) {
                            setCodeSentToEmail('');
                          }
                        }}
                        className="flex-1 min-w-0 bg-transparent text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none"
                      />
                      {emailVerifyMethod === 'otp' && (
                        <button
                          type="button"
                          disabled={sendingCode || busy || resendCooldown > 0}
                          onClick={requestEmailCode}
                          className="shrink-0 min-h-[36px] px-3 rounded-lg bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/70 text-[#231706] hover:brightness-105 font-bold text-xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {sendingCode
                            ? 'Sending...'
                            : resendCooldown > 0
                              ? `${resendCooldown}s`
                              : t('sendEmailCode')}
                        </button>
                      )}
                    </div>

                    {/* Method Sub-Switch Row: Code register vs Password registration (Email Link) */}
                    <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailVerifyMethod('otp');
                          clearAlerts();
                        }}
                        className={`inline-flex items-center gap-2 py-1.5 px-1 rounded-lg transition cursor-pointer ${
                          emailVerifyMethod === 'otp'
                            ? 'text-[#9A6816] font-semibold'
                            : 'text-[#6E604C] hover:text-[#231706] font-medium'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center border ${
                            emailVerifyMethod === 'otp'
                              ? 'bg-gradient-to-b from-[#F4D98D] to-[#C08B27] text-[#231706] border-[#9C6812]'
                              : 'bg-white text-[#7D6C52] border-[#DFC78E]'
                          }`}
                        >
                          123
                        </span>
                        <span>{t('codeRegisterTab')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEmailVerifyMethod('firebase_link');
                          clearAlerts();
                        }}
                        className={`inline-flex items-center gap-2 py-1.5 px-1 rounded-lg transition cursor-pointer ${
                          emailVerifyMethod === 'firebase_link'
                            ? 'text-[#9A6816] font-semibold'
                            : 'text-[#6E604C] hover:text-[#231706] font-medium'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center border ${
                            emailVerifyMethod === 'firebase_link'
                              ? 'bg-gradient-to-b from-[#F4D98D] to-[#C08B27] text-[#231706] border-[#9C6812]'
                              : 'bg-white text-[#7D6C52] border-[#DFC78E]'
                          }`}
                        >
                          ••
                        </span>
                        <span>{t('passwordRegisterTab')}</span>
                      </button>
                    </div>

                    {/* 6-Digit Gmail Code Box (in Code register mode) */}
                    {emailVerifyMethod === 'otp' && (
                      <div className="space-y-2">
                        {codeSentToEmail && (
                          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
                            <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>
                              Code sent to <strong className="font-mono-num">{codeSentToEmail}</strong> — check Gmail &amp; enter below.
                            </span>
                          </div>
                        )}

                        <div className="h-12 rounded-xl border border-[#DFC78E] bg-white focus-within:border-[#B8821D] focus-within:ring-2 focus-within:ring-[#D8A444]/25 flex items-center pl-3.5 pr-1.5 gap-2 transition">
                          <KeyRound className="w-4 h-4 text-[#B8821D] shrink-0" />
                          <span className="text-red-500 font-bold text-sm leading-none shrink-0">*</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            placeholder="Enter 6-digit Gmail code"
                            value={emailOtpCode}
                            onChange={(e) => setEmailOtpCode(e.target.value.replace(/[^\d]/g, ''))}
                            className="flex-1 min-w-0 bg-transparent font-mono-num text-sm font-bold tracking-widest text-[#1A150E] placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-[#8E8170] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handlePasteOtpCode}
                            className="shrink-0 min-h-[36px] px-3 rounded-lg bg-[#FAF5E8] hover:bg-[#F3E7C8] border border-[#DFC78E] text-[#8A5A10] font-bold text-xs cursor-pointer transition"
                          >
                            Paste
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Password Input Row with Show/Hide Toggle */}
                    <div className="h-12 rounded-xl border border-[#DFC78E] bg-white focus-within:border-[#B8821D] focus-within:ring-2 focus-within:ring-[#D8A444]/25 flex items-center pl-3.5 pr-1 gap-2 transition">
                      <Lock className="w-4 h-4 text-[#B8821D] shrink-0" />
                      <span className="text-red-500 font-bold text-sm leading-none shrink-0">*</span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={64}
                        placeholder="Enter password (min 6 chars)"
                        value={emailPassword}
                        onChange={(e) => setEmailPassword(e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#B8821D] hover:text-[#8A5A10] cursor-pointer shrink-0"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>

                    {/* 4-Segment Password Strength Meter */}
                    <div className="flex items-center gap-3 px-0.5">
                      <span className="text-xs font-medium text-[#544A3D] shrink-0">
                        {t('passwordStrength')}
                      </span>
                      <div className="grid grid-cols-4 gap-2 flex-1 max-w-[240px]">
                        {[0, 1, 2, 3].map((idx) => (
                          <div
                            key={idx}
                            className={`h-1.5 rounded-full transition-colors duration-200 ${strengthSegmentColor(idx)}`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* 18+ User Agreement Checkbox */}
                    <div className="flex items-start gap-2.5 pt-0.5 text-xs text-[#544A3D] leading-relaxed">
                      <input
                        id="worldwin-agreement-check"
                        type="checkbox"
                        checked={agreedTerms}
                        onChange={(e) => setAgreedTerms(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded accent-[#B8821D] cursor-pointer shrink-0"
                      />
                      <label htmlFor="worldwin-agreement-check" className="cursor-pointer select-none">
                        {t('agreeTermsPrefix')}{' '}
                        <button
                          type="button"
                          onClick={() => setShowAgreementModal(true)}
                          className="text-[#9A6816] hover:text-[#784E0B] hover:underline font-semibold cursor-pointer"
                        >
                          «{t('userAgreementLink')}»
                        </button>
                      </label>
                    </div>

                    {/* Primary Golden Register CTA */}
                    <button
                      type="submit"
                      disabled={busy || sendingCode}
                      className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 hover:brightness-105 active:scale-[0.99] text-[#231706] font-extrabold text-base shadow-[0_6px_18px_rgba(176,120,27,0.28)] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition"
                    >
                      <span>
                        {busy
                          ? emailVerifyMethod === 'otp'
                            ? 'Verifying & Registering...'
                            : 'Sending Verification Email...'
                          : t('registerTab')}
                      </span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleEmailLogin} className="space-y-3.5">
                    <p className="text-xs font-medium text-[#4A3C28]">
                      Login with your registered Gmail / Email &amp; Password
                    </p>

                    <div className="h-12 rounded-xl border border-[#DFC78E] bg-white focus-within:border-[#B8821D] focus-within:ring-2 focus-within:ring-[#D8A444]/25 flex items-center px-3.5 gap-2 transition">
                      <Mail className="w-4 h-4 text-[#B8821D] shrink-0" />
                      <span className="text-red-500 font-bold text-sm leading-none shrink-0">*</span>
                      <input
                        type="email"
                        required
                        maxLength={120}
                        placeholder="Please enter Gmail / Email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none"
                      />
                    </div>

                    <div className="h-12 rounded-xl border border-[#DFC78E] bg-white focus-within:border-[#B8821D] focus-within:ring-2 focus-within:ring-[#D8A444]/25 flex items-center pl-3.5 pr-1 gap-2 transition">
                      <Lock className="w-4 h-4 text-[#B8821D] shrink-0" />
                      <span className="text-red-500 font-bold text-sm leading-none shrink-0">*</span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={64}
                        placeholder="Enter password"
                        value={emailPassword}
                        onChange={(e) => setEmailPassword(e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#B8821D] hover:text-[#8A5A10] cursor-pointer shrink-0"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 hover:brightness-105 active:scale-[0.99] text-[#231706] font-extrabold text-base shadow-[0_6px_18px_rgba(176,120,27,0.28)] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition"
                    >
                      <span>{busy ? 'Signing in...' : t('emailLoginBtn')}</span>
                    </button>
                  </form>
                )}

                {/* Error & Setup Guidance Panels */}
                {errorMsg && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span className="font-medium">{errorMsg}</span>
                    </div>

                    {emailConfigHelp && (
                      <div className="text-[11px] text-[#3B2B10] bg-amber-50 rounded-lg p-2.5 space-y-1.5 border border-[#DFC78E]">
                        <p className="font-bold text-[#8A5A10]">For 6-Digit Email Code on Vercel / Custom Domain:</p>
                        <p>
                          Add <code className="font-mono font-bold">SMTP_HOST</code> (<code>smtp.gmail.com</code>),{' '}
                          <code className="font-mono font-bold">SMTP_PORT</code> (<code>465</code>),{' '}
                          <code className="font-mono font-bold">SMTP_USER</code>, and{' '}
                          <code className="font-mono font-bold">SMTP_PASS</code> in Vercel{' '}
                          <strong>Settings → Environment Variables (Production)</strong> and redeploy.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEmailVerifyMethod('firebase_link');
                            clearAlerts();
                          }}
                          className="font-bold text-[#9A6816] underline cursor-pointer"
                        >
                          Or switch to Password registration (Firebase Email Link) →
                        </button>
                      </div>
                    )}

                    {emailProviderDisabledHelp && (
                      <div className="text-[11px] text-[#3B2B10] bg-amber-50 rounded-lg p-2.5 space-y-1.5 border border-[#DFC78E]">
                        <p className="font-bold text-[#8A5A10]">Enable Email/Password in Firebase Console:</p>
                        <p>1. Open Authentication → Sign-in method → Enable Email/Password.</p>
                        <p>2. Save, then return here to complete creating your Game ID.</p>
                        <a
                          href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#9A6816] font-bold underline"
                        >
                          <span>Open Firebase Auth Providers</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}

                    {unauthorizedDomainHelp && (
                      <div className="text-[11px] text-[#3B2B10] bg-amber-50 rounded-lg p-2.5 space-y-1.5 border border-[#DFC78E]">
                        <p className="font-bold text-[#8A5A10]">Authorize Domains in Firebase Console:</p>
                        <p>
                          Add{' '}
                          <code className="font-mono font-bold">
                            {typeof window !== 'undefined' ? window.location.hostname : 'worldwin447.com'}
                          </code>
                          , <code className="font-mono font-bold">worldwin447.com</code>,{' '}
                          <code className="font-mono font-bold">worldwin447.pk</code>, and{' '}
                          <code className="font-mono font-bold">worldwin447.vercel.app</code> under Authentication →
                          Settings → Authorized domains.
                        </p>
                        <div className="flex items-center gap-3 flex-wrap pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const host =
                                typeof window !== 'undefined' ? window.location.hostname : 'worldwin447.com';
                              navigator.clipboard?.writeText(host);
                              setCopiedDomain(true);
                              setTimeout(() => setCopiedDomain(false), 1800);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DFC78E] bg-white px-2 py-1 text-[11px] font-bold text-[#8A5A10] cursor-pointer"
                          >
                            {copiedDomain ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedDomain ? 'Domain Copied' : 'Copy Current Domain'}</span>
                          </button>
                          <a
                            href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#9A6816] font-bold underline"
                          >
                            <span>Open Authorized Domains</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Google Section: Hairline Divider + Centered Circular Google G Button */}
                <div className="pt-2 space-y-3">
                  <div className="flex items-center gap-3 text-xs text-[#7D6C52] font-medium">
                    <span className="h-px flex-1 bg-[#E5D7B7]" />
                    <span>{t('orContinueWith')}</span>
                    <span className="h-px flex-1 bg-[#E5D7B7]" />
                  </div>

                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={loginWithGoogle}
                      aria-label={t('signInGoogle')}
                      title={t('signInGoogle')}
                      className="w-12 h-12 rounded-full border border-[#DFC78E] bg-white shadow-sm hover:shadow-md hover:border-[#B8821D] active:scale-95 flex items-center justify-center transition cursor-pointer"
                    >
                      <GoogleMark />
                    </button>
                    <button
                      type="button"
                      onClick={loginWithGoogle}
                      className="text-xs font-semibold text-[#544A3D] hover:text-[#9A6816] cursor-pointer"
                    >
                      {t('signInGoogle')}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Side Column on Desktop / Compact Below on Mobile: WORLDWIN Info, App Install & Official Links */}
        <div className="lg:col-span-5 rounded-3xl border border-[#E5D7B7] bg-white/95 p-5 sm:p-6 shadow-[0_14px_40px_rgba(165,120,34,0.10)] space-y-4">
          <div className="hidden lg:flex flex-col items-center text-center pb-2 border-b border-[#EDE3CB]">
            <WorldWinLogo variant="crown3d" theme="light" size="md" align="center" subtitle="Best game in the World" />
            <p className="mt-2 text-xs text-[#544A3D] leading-relaxed">{t('signInRequired')}</p>
          </div>

          <div className="space-y-2.5">
            <div className="leading-snug">
              <div className="font-bold text-sm text-[#231706]">Install Mobile / Desktop App</div>
              <div className="text-xs text-[#6E604C] mt-0.5">
                Play Aviator, Dragon vs Tiger &amp; 11 Auto Games
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <PWAInstallButton label={t('installApp')} compact alwaysShow />
              <button
                type="button"
                onClick={() => {
                  const url = getPublicAppUrl();
                  if (navigator.share) {
                    navigator
                      .share({
                        title: t('appName'),
                        text: 'Download & Play Aviator + Dragon vs Tiger on WORLDWIN!',
                        url,
                      })
                      .catch(() => {});
                  } else {
                    navigator.clipboard?.writeText(url);
                    notifyToast(`Link copied (${url}) to share!`, 'green');
                  }
                }}
                title={t('share')}
                className="w-11 h-11 rounded-xl border border-[#DFC78E] bg-[#FAF8F2] hover:bg-white flex items-center justify-center text-[#B8821D] hover:border-[#9C6812] shadow-xs cursor-pointer transition"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#EDE3CB]">
            <div className="text-[11px] font-bold text-[#6E604C] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#C08B27]" />
              <span>Official WORLDWIN Links</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {OFFICIAL_DOMAINS.map((domainUrl) => {
                const label = domainUrl.replace(/^https?:\/\//, '');
                const isCopied = copiedOfficialUrl === domainUrl;
                return (
                  <div
                    key={domainUrl}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E5D7B7] bg-[#FAF8F2] px-3 py-1.5 text-xs"
                  >
                    <a
                      href={domainUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#8A5A10] hover:underline truncate"
                    >
                      <span className="truncate">{label}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(domainUrl);
                        setCopiedOfficialUrl(domainUrl);
                        notifyToast(`Copied ${label}!`, 'green');
                        setTimeout(() => setCopiedOfficialUrl(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DFC78E] bg-white px-2.5 py-1 text-[11px] font-bold text-[#8A5A10] hover:border-[#B8821D] cursor-pointer shrink-0"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-1 flex items-center justify-center gap-2 text-xs text-[#544A3D] font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#C08B27] shrink-0" />
            <span>Instant Game ID · 10 Coin Welcome Bonus · Cloud Wallet</span>
          </div>
        </div>
      </div>

      {/* 18+ User Agreement Dialog */}
      {showAgreementModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAgreementModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DFC78E] bg-white p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EDE3CB] pb-2.5">
              <h3 className="font-bold text-base text-[#231706]">WORLDWIN 18+ User Agreement</h3>
              <button
                type="button"
                onClick={() => setShowAgreementModal(false)}
                aria-label="Close User Agreement"
                className="w-9 h-9 rounded-lg hover:bg-[#FAF8F2] flex items-center justify-center text-[#6E604C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#544A3D] space-y-2 leading-relaxed">
              <p>1. You must be at least 18 years old to register and participate in WORLDWIN games.</p>
              <p>
                2. Accounts must be registered with a valid Gmail / Email verification code or Google Sign-In so your
                Coin Wallet and Game ID remain synced across devices.
              </p>
              <p>
                3. Live automated rounds run continuously on fair schedule; all wagers remain entirely under your manual
                control.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAgreedTerms(true);
                setShowAgreementModal(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] font-extrabold text-sm hover:brightness-105 cursor-pointer"
            >
              I Agree (18+)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

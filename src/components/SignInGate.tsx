import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  Phone,
  RefreshCw,
  Share2,
  User,
} from 'lucide-react';
import {
  auth,
  ConfirmationResult,
  createUserWithEmailAndPassword,
  FIREBASE_PROJECT_ID,
  RecaptchaVerifier,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  updateProfile,
} from '../firebase';
import { useCasino } from '../context/CasinoContext';
import { useTranslator } from '../i18n/translations';
import { LanguageCode } from '../types/casino';
import {
  getApiUrl,
  getFallbackBackendApiUrl,
  getPublicAppUrl,
  OFFICIAL_DOMAINS,
} from '../utils/appUrls';
import { casinoSound } from '../utils/sound';
import { PWAInstallButton } from './PWAInstallButton';
import { WorldWinLogo } from './WorldWinLogo';

const COUNTRY_CODES = [
  { code: '+92', label: 'PK +92' },
  { code: '+91', label: 'IN +91' },
  { code: '+971', label: 'UAE +971' },
  { code: '+966', label: 'KSA +966' },
  { code: '+44', label: 'UK +44' },
  { code: '+1', label: 'US +1' },
  { code: '+880', label: 'BD +880' },
  { code: '+974', label: 'QA +974' },
  { code: '+968', label: 'OM +968' },
  { code: '+965', label: 'KW +965' },
  { code: '+973', label: 'BH +973' },
  { code: '+60', label: 'MY +60' },
];

type AuthChannel = 'email' | 'phone';
type EmailSubMode = 'signup' | 'login';
type EmailVerifyMethod = 'otp' | 'firebase_link';

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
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

function formatNormalizedPhone(countryCode: string, rawInput: string): { fullPhone: string; localDigits: string } {
  const dialDigits = countryCode.replace(/[^\d]/g, '');
  let digits = rawInput.replace(/[^\d]/g, '');
  if (digits.startsWith('00' + dialDigits)) {
    digits = digits.slice(2 + dialDigits.length);
  } else if (digits.startsWith(dialDigits) && digits.length > dialDigits.length + 6) {
    digits = digits.slice(dialDigits.length);
  }
  digits = digits.replace(/^0+/, '');
  return {
    fullPhone: `${countryCode}${digits}`,
    localDigits: digits,
  };
}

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

  const [channel, setChannel] = useState<AuthChannel>('email');

  // --- Email OTP & Firebase Link Verification State ---
  const [emailSubMode, setEmailSubMode] = useState<EmailSubMode>('signup');
  const [emailVerifyMethod, setEmailVerifyMethod] = useState<EmailVerifyMethod>('otp');
  const [emailStep, setEmailStep] = useState<'email' | 'code'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailChallengeToken, setEmailChallengeToken] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [emailConfigHelp, setEmailConfigHelp] = useState(false);
  const [emailProviderDisabledHelp, setEmailProviderDisabledHelp] = useState(false);

  // --- Phone OTP State ---
  const [countryCode, setCountryCode] = useState('+92');
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [phoneStep, setPhoneStep] = useState<'phone' | 'otp'>('phone');
  const [phoneResendCooldown, setPhoneResendCooldown] = useState(0);
  const [recaptchaMode, setRecaptchaMode] = useState<'invisible' | 'normal'>('invisible');
  const [phoneDisabledHelp, setPhoneDisabledHelp] = useState(false);
  const [phoneBillingHelp, setPhoneBillingHelp] = useState(false);
  const [unauthorizedDomainHelp, setUnauthorizedDomainHelp] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedOfficialUrl, setCopiedOfficialUrl] = useState<string | null>(null);

  // --- Shared UI State ---
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recaptchaRef = useRef<HTMLDivElement | null>(null);
  const verifierRef = useRef<RecaptchaVerifier | null>(null);

  const resetRecaptchaWidget = () => {
    try {
      verifierRef.current?.clear();
    } catch {
      // Ignore cleanup errors
    }
    verifierRef.current = null;
    if (recaptchaRef.current) {
      recaptchaRef.current.innerHTML = '';
    }
  };

  useEffect(() => {
    return () => {
      resetRecaptchaWidget();
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (phoneResendCooldown <= 0) return;
    const timer = window.setTimeout(() => setPhoneResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [phoneResendCooldown]);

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
    setPhoneDisabledHelp(false);
    setPhoneBillingHelp(false);
    setUnauthorizedDomainHelp(false);
    setEmailConfigHelp(false);
    setEmailProviderDisabledHelp(false);
  };

  const postAuthJson = async (path: string, body: Record<string, unknown>) => {
    const primaryUrl = getApiUrl(path);
    const fallbackUrl = getFallbackBackendApiUrl(path);
    try {
      const resp = await fetch(primaryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (resp.status !== 404 && (resp.status < 500 || primaryUrl === fallbackUrl)) {
        return resp;
      }
      if (primaryUrl === fallbackUrl) {
        return resp;
      }
      const fallbackResp = await fetch(fallbackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const contentType = fallbackResp.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return fallbackResp;
      }
      return resp;
    } catch {
      if (primaryUrl === fallbackUrl) {
        throw new Error('Network error');
      }
    }
    return fetch(fallbackUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  };

  // --- Email OTP Handlers ---
  const requestEmailCode = async () => {
    clearAlerts();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 120) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setBusy(true);
    casinoSound.playChip();
    try {
      const resp = await postAuthJson('/api/auth/email/send-otp', { email: cleanEmail });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (data?.resendSandboxRestricted || data?.needsEmailConfig || resp.status >= 500 || !data?.error) {
          setEmailConfigHelp(true);
          setEmailVerifyMethod('firebase_link');
          setErrorMsg(
            `${data?.error || '6-digit SMTP email service returned a server error.'} Switched below to Firebase Email Verification so you can verify your email directly and create your Game ID.`
          );
          return;
        }
        setErrorMsg(data.error);
        return;
      }

      setEmailChallengeToken(typeof data?.challengeToken === 'string' ? data.challengeToken : '');
      setEmailStep('code');
      setResendCooldown(45);
      notifyToast(`6-digit code sent to ${cleanEmail}`, 'green');
    } catch {
      setErrorMsg('Network error sending verification code. You can also try Firebase Email Verification below.');
      setEmailVerifyMethod('firebase_link');
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestEmailCode();
  };

  const handleVerifyEmailAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();

    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanCode = emailOtpCode.replace(/[^\d]/g, '');
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit verification code sent to your email.');
      return;
    }
    if (emailPassword.length < 6) {
      setErrorMsg('Create a password with at least 6 characters for future logins.');
      return;
    }

    setBusy(true);
    try {
      const verifyResp = await postAuthJson('/api/auth/email/verify-otp', {
        email: cleanEmail,
        code: cleanCode,
        challengeToken: emailChallengeToken,
      });
      const verifyData = await verifyResp.json().catch(() => ({}));
      if (!verifyResp.ok || !verifyData?.ok) {
        setErrorMsg(verifyData?.error || 'Invalid or expired verification code.');
        return;
      }

      const cleanNick = playerName.trim().slice(0, 40);
      if (cleanNick && typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem('worldwin_pending_display_name', cleanNick);
        } catch {
          // Ignore storage error
        }
      }

      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, emailPassword);
      if (cleanNick) {
        await updateProfile(cred.user, { displayName: cleanNick }).catch(() => {});
      }

      casinoSound.playWin();
      notifyToast('Email verified! Creating your Game ID & +10 Bonus Coins...', 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);
      if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setEmailProviderDisabledHelp(true);
        setErrorMsg('Email/Password sign-in is not yet enabled in your Firebase Console.');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('This email already has a Game ID. Switch to "Login with Email" to sign in.');
        setEmailSubMode('login');
      } else if (code === 'auth/weak-password') {
        setErrorMsg('Password must be at least 6 characters.');
      } else {
        setErrorMsg(message || 'Could not create verified Game ID.');
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Firebase Built-in Email Verification Link Flow (Zero SMTP/Resend needed) ---
  const handleSendFirebaseEmailVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();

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
    const cleanNick = playerName.trim().slice(0, 40);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('worldwin_require_email_verify', cleanEmail);
        if (cleanNick) {
          window.sessionStorage.setItem('worldwin_pending_display_name', cleanNick);
        }
      } catch {
        // Ignore storage error
      }
    }

    try {
      auth.languageCode = language;
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, emailPassword);
      if (cleanNick) {
        await updateProfile(cred.user, { displayName: cleanNick }).catch(() => {});
      }
      await sendEmailVerification(cred.user, {
        url: typeof window !== 'undefined' ? window.location.origin : getPublicAppUrl(),
      });
      setResendCooldown(45);
      notifyToast(`Verification email sent to ${cleanEmail}! Check Inbox & Spam.`, 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);

      if (code === 'auth/email-already-in-use') {
        // Attempt sign-in with entered password so unverified users can re-send their link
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
          await sendEmailVerification(existingCred.user, {
            url: typeof window !== 'undefined' ? window.location.origin : getPublicAppUrl(),
          });
          setResendCooldown(45);
          notifyToast(`Verification email re-sent to ${cleanEmail}!`, 'green');
          return;
        } catch {
          try {
            window.sessionStorage.removeItem('worldwin_require_email_verify');
          } catch {
            // Ignore
          }
          setErrorMsg('This email already has an account. Enter your existing password or use "Login with Email".');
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
      await sendEmailVerification(auth.currentUser, {
        url: typeof window !== 'undefined' ? window.location.origin : getPublicAppUrl(),
      });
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
        setErrorMsg('Incorrect email or password. New members can switch to "New Player (Email Code)".');
      } else {
        setErrorMsg(message || 'Could not sign in with Email.');
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Phone OTP Handlers ---
  const sendPhoneVerificationCode = async (overrideMode?: 'invisible' | 'normal') => {
    clearAlerts();
    const { fullPhone, localDigits } = formatNormalizedPhone(countryCode, phoneInput);
    if (localDigits.length < 7 || localDigits.length > 14) {
      setErrorMsg('Please enter a valid phone number.');
      return;
    }

    const activeMode = overrideMode || recaptchaMode;
    setBusy(true);
    casinoSound.playChip();

    try {
      resetRecaptchaWidget();
      if (!recaptchaRef.current) {
        throw new Error('Verification widget failed to initialize.');
      }

      auth.languageCode = language;
      const verifier = new RecaptchaVerifier(auth, recaptchaRef.current, {
        size: activeMode,
        callback: () => {
          // reCAPTCHA solved
        },
        'expired-callback': () => {
          resetRecaptchaWidget();
        },
      });
      verifierRef.current = verifier;

      if (activeMode === 'normal') {
        await verifier.render();
      }

      const result = await signInWithPhoneNumber(auth, fullPhone, verifier);
      setConfirmation(result);
      setPhoneStep('otp');
      setPhoneResendCooldown(45);
      notifyToast(`Verification code sent to ${fullPhone}`, 'green');
    } catch (err: unknown) {
      resetRecaptchaWidget();
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);

      if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setPhoneDisabledHelp(true);
        setErrorMsg('Phone OTP provider or SMS region is not enabled in your Firebase Console.');
      } else if (code === 'auth/billing-not-enabled' || code === 'auth/quota-exceeded') {
        setPhoneBillingHelp(true);
        setErrorMsg(
          'Firebase Phone SMS quota/billing is not active on this project. Enable Blaze SMS or add test phone numbers in Firebase Console.'
        );
      } else if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/invalid-app-credential' ||
        message.includes('unauthorized-domain')
      ) {
        setUnauthorizedDomainHelp(true);
        setErrorMsg(
          'This domain must be listed under Authorized Domains in Firebase Authentication before Phone OTP can send SMS.'
        );
      } else if (
        code === 'auth/captcha-check-failed' ||
        code === 'auth/missing-recaptcha-token' ||
        message.toLowerCase().includes('recaptcha')
      ) {
        setRecaptchaMode('normal');
        setErrorMsg('Complete the security checkbox below, then tap Send Verification Code again.');
      } else if (code === 'auth/invalid-phone-number') {
        setErrorMsg('Invalid phone number format. Check country code and digits.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Too many SMS attempts. Please wait a few minutes or verify with Email / Google.');
      } else {
        setErrorMsg(message || 'Could not send phone verification code.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendPhoneVerificationCode();
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    const cleanOtp = phoneOtpCode.replace(/[^\d]/g, '');
    if (cleanOtp.length < 6) {
      setErrorMsg('Enter the 6-digit verification code.');
      return;
    }

    setBusy(true);
    clearAlerts();
    try {
      const cleanNick = playerName.trim().slice(0, 40);
      if (cleanNick && typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem('worldwin_pending_display_name', cleanNick);
        } catch {
          // Ignore storage error
        }
      }
      const cred = await confirmation.confirm(cleanOtp);
      if (cleanNick && cred?.user) {
        await updateProfile(cred.user, { displayName: cleanNick }).catch(() => {});
      }
      casinoSound.playWin();
      notifyToast('Verified! Creating your Game ID & +10 Bonus Coins...', 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : 'Invalid verification code.';
      if (code === 'auth/code-expired' || message.includes('code-expired')) {
        setErrorMsg('SMS code expired. Tap "Resend Code" to get a new 6-digit code.');
      } else if (code === 'auth/invalid-verification-code' || message.includes('invalid-verification-code')) {
        setErrorMsg('Incorrect 6-digit code. Please check your SMS and try again.');
      } else {
        setErrorMsg(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const normalizedPreview = formatNormalizedPhone(countryCode, phoneInput);

  return (
    <div className="min-h-screen relative flex items-center justify-center p-3 sm:p-6 bg-[#FAF8F2] text-[#231B12] overflow-x-hidden">
      {/* White + Soft Golden Ambient Glow & Delicate Marble Vein Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 90% 55% at 50% 0%, rgba(246,217,138,0.34) 0%, rgba(255,255,255,0.96) 52%, #F6F0E2 100%)',
        }}
      />
      <svg
        viewBox="0 0 1200 1200"
        preserveAspectRatio="xMidYMid slice"
        className="fixed inset-0 w-full h-full opacity-35 pointer-events-none select-none"
        aria-hidden="true"
      >
        <path
          d="M-60 220 C240 160, 420 340, 740 260 C960 205, 1100 120, 1260 180"
          fill="none"
          stroke="#D6B15E"
          strokeWidth="1.4"
          strokeOpacity="0.45"
        />
        <path
          d="M-40 520 C190 610, 480 420, 760 540 C980 635, 1120 460, 1260 510"
          fill="none"
          stroke="#C89E42"
          strokeWidth="1.1"
          strokeOpacity="0.32"
        />
        <path
          d="M-40 940 C280 860, 560 1030, 880 910 C1040 850, 1160 930, 1260 880"
          fill="none"
          stroke="#D6B15E"
          strokeWidth="1.2"
          strokeOpacity="0.36"
        />
      </svg>

      {/* Main White + Gold Royal Card */}
      <div className="relative z-10 w-full max-w-[460px] rounded-3xl border border-[#E5D7B7] bg-white/95 p-5 sm:p-7 shadow-[0_24px_70px_rgba(165,120,34,0.16)] backdrop-blur-md space-y-4">
        {/* Top Header Row: 10 Coin Sign-In Bonus (Green) + EN / UR / HI (White & Gold) */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#2C8B4F] via-[#1F6F3D] to-[#134E29] border border-emerald-400/50 text-xs font-bold text-white shadow-[0_4px_12px_rgba(22,101,52,0.25)] whitespace-nowrap shrink-0">
            <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{t('welcomeBonusTag')}</span>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[#E2D4B2] bg-[#FAF8F2] p-1 shadow-xs">
            <Globe className="w-3.5 h-3.5 text-[#B88422] ml-1 shrink-0" />
            {(['en', 'ur', 'hi'] as LanguageCode[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase transition cursor-pointer whitespace-nowrap ${
                  language === lang
                    ? 'bg-gradient-to-b from-[#F4D98D] via-[#D8A444] to-[#B68122] text-[#231706] shadow-xs'
                    : 'text-[#3A3125] hover:bg-white'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        {/* Center Brand: Golden 3D Crown + WORLDWIN + Best game in the World */}
        <div className="text-center flex flex-col items-center pt-1">
          <WorldWinLogo
            variant="crown3d"
            theme="light"
            size="lg"
            align="center"
            subtitle="Best game in the World"
          />
          <p className="mt-2.5 text-xs sm:text-[13px] text-[#2B231A] leading-relaxed max-w-sm font-medium">
            {t('signInRequired')}
          </p>
        </div>

        {/* Pending Firebase Email Verification Screen */}
        {awaitingEmailVerification && firebaseUser ? (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-50/70 p-4 space-y-3.5 text-center">
            <MailCheck className="w-10 h-10 text-emerald-700 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display text-sm font-extrabold text-emerald-950">
                Verify Your Email Inbox
              </h3>
              <p className="text-xs text-emerald-900 leading-relaxed">
                We sent a verification email to{' '}
                <strong className="font-mono-num">{firebaseUser.email}</strong>. Open the email (check Spam if needed),
                click the verification link, then tap below.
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
              className="w-full min-h-[46px] py-2.5 rounded-xl bg-gradient-to-b from-[#2C8B4F] via-[#1F6F3D] to-[#134E29] text-white font-display font-extrabold text-xs tracking-wider uppercase shadow cursor-pointer hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{busy ? 'CHECKING...' : "I've Verified — Create Game ID"}</span>
            </button>

            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <button
                type="button"
                disabled={busy || resendCooldown > 0}
                onClick={handleResendFirebaseVerificationEmail}
                className="inline-flex items-center gap-1 font-bold text-[#9A6816] hover:underline disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email'}</span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="font-bold text-red-700 hover:underline cursor-pointer"
              >
                Change Email
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Verification Channel Switcher: Email Code vs Phone OTP */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setChannel('email');
                  clearAlerts();
                }}
                className={`min-h-[44px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                  channel === 'email'
                    ? 'bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9E6A14]/70 text-[#231706] shadow-[0_4px_14px_rgba(176,120,27,0.28)]'
                    : 'bg-white border border-[#E1D4B4] text-[#2D251C] shadow-xs hover:border-[#C79A3B]'
                }`}
              >
                <Mail className="w-4 h-4 shrink-0" />
                <span>{t('emailTab')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setChannel('phone');
                  clearAlerts();
                }}
                className={`min-h-[44px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                  channel === 'phone'
                    ? 'bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] border border-[#9E6A14]/70 text-[#231706] shadow-[0_4px_14px_rgba(176,120,27,0.28)]'
                    : 'bg-white border border-[#E1D4B4] text-[#2D251C] shadow-xs hover:border-[#C79A3B]'
                }`}
              >
                <Phone className="w-4 h-4 shrink-0 text-[#B88422]" />
                <span>{t('phoneTab')}</span>
              </button>
            </div>

            {/* EMAIL VERIFICATION FLOW */}
            {channel === 'email' && (
              <div className="space-y-3.5">
                {/* New Member vs Returning Login toggle */}
                <div className="flex items-center justify-between gap-1.5 text-xs bg-[#FAF8F2] border border-[#E4D8B9] rounded-xl p-1 shadow-inner">
                  <button
                    type="button"
                    onClick={() => {
                      setEmailSubMode('signup');
                      clearAlerts();
                    }}
                    className={`flex-1 py-2 px-2 rounded-lg font-bold cursor-pointer transition whitespace-nowrap ${
                      emailSubMode === 'signup'
                        ? 'bg-gradient-to-b from-[#2C8B4F] via-[#1F6F3D] to-[#134E29] text-white shadow-sm'
                        : 'text-[#3A3125] hover:bg-white'
                    }`}
                  >
                    {t('emailNewPlayer')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailSubMode('login');
                      clearAlerts();
                    }}
                    className={`flex-1 py-2 px-2 rounded-lg font-bold cursor-pointer transition whitespace-nowrap ${
                      emailSubMode === 'login'
                        ? 'bg-gradient-to-b from-[#F5DA8D] via-[#D8A444] to-[#B0781B] text-[#231706] shadow-sm'
                        : 'text-[#3A3125] hover:bg-white'
                    }`}
                  >
                    {t('emailExistingPlayer')}
                  </button>
                </div>

                {emailSubMode === 'signup' ? (
                  emailVerifyMethod === 'firebase_link' ? (
                    <form onSubmit={handleSendFirebaseEmailVerification} className="space-y-3">
                      <div className="rounded-xl border border-[#DFC78E] bg-[#FAF8F2] px-3 py-2 text-[11px] text-[#3B2B10] flex items-center justify-between gap-2">
                        <span className="font-semibold">Firebase Direct Email Verification (All Emails)</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEmailVerifyMethod('otp');
                            clearAlerts();
                          }}
                          className="text-[#9A6816] font-bold underline shrink-0 cursor-pointer"
                        >
                          Use 6-Digit Code
                        </button>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-[#C08B27]" />
                          <span>{t('emailLabel')}</span>
                        </label>
                        <input
                          type="email"
                          required
                          maxLength={120}
                          placeholder="player@gmail.com"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1A150E] placeholder:text-[#8E8170] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-[#C08B27]" />
                          <span>{t('nicknameLabel')}</span>
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          placeholder="WorldWinPlayer"
                          value={playerName}
                          onChange={(e) => setPlayerName(e.target.value)}
                          className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm font-medium text-[#1A150E] placeholder:text-[#8E8170] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#C08B27]" />
                          <span>{t('passwordLabel')}</span>
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          maxLength={64}
                          placeholder="••••••"
                          value={emailPassword}
                          onChange={(e) => setEmailPassword(e.target.value)}
                          className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#2C8B4F] via-[#1F6F3D] to-[#134E29] text-white font-display font-extrabold text-xs sm:text-sm tracking-wider uppercase shadow-[0_6px_16px_rgba(22,101,52,0.3)] hover:brightness-110 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <MailCheck className="w-4 h-4 shrink-0" />
                        <span>{busy ? 'SENDING VERIFICATION EMAIL...' : 'Verify Email & Create Game ID'}</span>
                      </button>
                    </form>
                  ) : emailStep === 'email' ? (
                    <form onSubmit={handleSendEmailOtp} className="space-y-3">
                      <div>
                        <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-[#C08B27]" />
                          <span>{t('emailLabel')}</span>
                        </label>
                        <input
                          type="email"
                          required
                          maxLength={120}
                          placeholder="player@gmail.com"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1A150E] placeholder:text-[#8E8170] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-[#C08B27]" />
                          <span>{t('nicknameLabel')}</span>
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          placeholder="WorldWinPlayer"
                          value={playerName}
                          onChange={(e) => setPlayerName(e.target.value)}
                          className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm font-medium text-[#1A150E] placeholder:text-[#8E8170] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] font-display font-extrabold text-sm tracking-wider uppercase shadow-[0_6px_18px_rgba(176,120,27,0.32)] hover:brightness-105 active:scale-[0.99] transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <span>{busy ? 'SENDING CODE...' : t('sendEmailCode')}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>

                      <div className="text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setEmailVerifyMethod('firebase_link');
                            clearAlerts();
                          }}
                          className="text-[11px] font-bold text-[#8A5A10] hover:underline cursor-pointer"
                        >
                          Or verify directly via Firebase Email Link →
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyEmailAndRegister} className="space-y-3">
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center justify-between gap-2">
                        <span className="truncate">
                          Code sent to <strong className="font-mono-num">{emailInput.trim().toLowerCase()}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEmailStep('email');
                            setEmailOtpCode('');
                            clearAlerts();
                          }}
                          className="text-[#9A6816] font-bold underline shrink-0 cursor-pointer"
                        >
                          Change
                        </button>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-[#1F1A14] flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-[#C08B27]" />
                            <span>{t('otpLabel')}</span>
                          </label>
                          <button
                            type="button"
                            disabled={busy || resendCooldown > 0}
                            onClick={requestEmailCode}
                            className="text-[11px] font-bold text-[#9A6816] hover:text-[#784E0B] disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          placeholder="123456"
                          value={emailOtpCode}
                          onChange={(e) => setEmailOtpCode(e.target.value.replace(/[^\d]/g, ''))}
                          className="w-full text-center tracking-[0.45em] rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-4 py-2.5 font-mono-num text-xl font-extrabold text-[#1A150E] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#C08B27]" />
                          <span>{t('passwordLabel')}</span>
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          maxLength={64}
                          placeholder="••••••"
                          value={emailPassword}
                          onChange={(e) => setEmailPassword(e.target.value)}
                          className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#2C8B4F] via-[#1F6F3D] to-[#134E29] text-white font-display font-extrabold text-sm tracking-wider uppercase shadow-[0_6px_16px_rgba(22,101,52,0.3)] hover:brightness-110 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{busy ? 'CREATING GAME ID...' : t('verifyEmailCreateId')}</span>
                      </button>
                    </form>
                  )
                ) : (
                  <form onSubmit={handleEmailLogin} className="space-y-3">
                    <div>
                      <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[#C08B27]" />
                        <span>{t('emailLabel')}</span>
                      </label>
                      <input
                        type="email"
                        required
                        maxLength={120}
                        placeholder="player@gmail.com"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#C08B27]" />
                        <span>{t('loginPasswordLabel')}</span>
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        maxLength={64}
                        placeholder="••••••"
                        value={emailPassword}
                        onChange={(e) => setEmailPassword(e.target.value)}
                        className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] font-display font-extrabold text-sm tracking-wider uppercase shadow-[0_6px_18px_rgba(176,120,27,0.32)] hover:brightness-105 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      <span>{busy ? 'SIGNING IN...' : t('emailLoginBtn')}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* PHONE OTP FLOW */}
            {channel === 'phone' &&
              (phoneStep === 'phone' ? (
                <form onSubmit={handleSendPhoneOtp} className="space-y-3.5">
                  <div>
                    <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#C08B27]" />
                      <span>{t('phoneLabel')}</span>
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-2.5 py-2.5 text-xs font-mono-num font-bold text-[#1A150E] focus:outline-none focus:border-[#B8821D]"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        required
                        placeholder="3001234567"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 font-mono-num text-sm font-semibold text-[#1A150E] placeholder:text-[#8E8170] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1F1A14] mb-1.5 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#C08B27]" />
                      <span>{t('nicknameLabel')}</span>
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="WorldWinPlayer"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      className="w-full rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-3.5 py-2.5 text-sm font-medium text-[#1A150E] placeholder:text-[#8E8170] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DC93] via-[#D8A444] to-[#B0781B] border border-[#9C6812]/80 text-[#231706] font-display font-extrabold text-sm tracking-wider uppercase shadow-[0_6px_18px_rgba(176,120,27,0.32)] hover:brightness-105 active:scale-[0.99] transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <span>{busy ? 'SENDING CODE...' : t('sendOtp')}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyPhoneOtp} className="space-y-3.5">
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
                    <span>
                      Code sent to <strong className="font-mono-num">{normalizedPreview.fullPhone}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneStep('phone');
                        setPhoneOtpCode('');
                        clearAlerts();
                      }}
                      className="text-[#9A6816] font-bold underline cursor-pointer shrink-0"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-[#1F1A14] flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#C08B27]" />
                        <span>{t('otpLabel')}</span>
                      </label>
                      <button
                        type="button"
                        disabled={busy || phoneResendCooldown > 0}
                        onClick={() => sendPhoneVerificationCode()}
                        className="text-[11px] font-bold text-[#9A6816] hover:text-[#784E0B] disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{phoneResendCooldown > 0 ? `Resend in ${phoneResendCooldown}s` : 'Resend Code'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      placeholder="123456"
                      value={phoneOtpCode}
                      onChange={(e) => setPhoneOtpCode(e.target.value.replace(/[^\d]/g, ''))}
                      className="w-full text-center tracking-[0.45em] rounded-xl border-[1.5px] border-[#DFC78E] bg-white px-4 py-3 font-mono-num text-xl font-extrabold text-[#1A150E] focus:outline-none focus:border-[#B8821D] focus:ring-2 focus:ring-[#E5BA64]/30"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#2C8B4F] via-[#1F6F3D] to-[#134E29] text-white font-display font-extrabold text-sm tracking-wider uppercase shadow-[0_6px_16px_rgba(22,101,52,0.3)] hover:brightness-110 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{busy ? 'VERIFYING...' : t('verifyOtp')}</span>
                  </button>
                </form>
              ))}
          </>
        )}

        {/* Recaptcha mount point (visible only when fallback switches to normal mode) */}
        <div
          ref={recaptchaRef}
          className={recaptchaMode === 'normal' ? 'flex justify-center pt-1' : 'min-h-0'}
        />

        {/* Error & Provider Setup Guides */}
        {errorMsg && (
          <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="font-medium">{errorMsg}</span>
            </div>

            {emailConfigHelp && (
              <div className="text-[11px] text-[#3B2B10] bg-amber-50 rounded-lg p-2.5 space-y-1 border border-[#DFC78E]">
                <p className="font-bold text-[#8A5A10]">For 6-Digit Email Code to All Members:</p>
                <p>
                  Verify a sender domain in Resend + set <code className="font-mono font-bold text-[#784907]">SMTP_FROM</code>, or add Gmail SMTP{' '}
                  <code className="font-mono font-bold text-[#784907]">SMTP_HOST</code>,{' '}
                  <code className="font-mono font-bold text-[#784907]">SMTP_USER</code>,{' '}
                  <code className="font-mono font-bold text-[#784907]">SMTP_PASS</code> in Secrets. Meanwhile, you can use the{' '}
                  <strong>Firebase Direct Email Verification</strong> form above right now!
                </p>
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

            {(phoneDisabledHelp || phoneBillingHelp) && (
              <div className="text-[11px] text-[#3B2B10] bg-amber-50 rounded-lg p-2.5 space-y-1.5 border border-[#DFC78E]">
                <p className="font-bold text-[#8A5A10]">Configure Phone SMS Verification in Firebase Console:</p>
                <p>1. Open Authentication → Sign-in method → Enable Phone.</p>
                <p>2. Check Settings → SMS region policy and allow your target countries (e.g. Pakistan +92, India +91).</p>
                <p>
                  3. Enable Blaze billing for live carrier SMS, or add numbers under &ldquo;Phone numbers for testing&rdquo; for instant testing.
                </p>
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
                  <code className="font-mono font-bold text-[#784907]">
                    {typeof window !== 'undefined' ? window.location.hostname : 'worldwin447.com'}
                  </code>
                  , <code className="font-mono font-bold text-[#784907]">worldwin447.com</code>,{' '}
                  <code className="font-mono font-bold text-[#784907]">worldwin447.pk</code>, and{' '}
                  <code className="font-mono font-bold text-[#784907]">worldwin447.vercel.app</code> under Authentication
                  → Settings → Authorized domains.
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
                    {copiedDomain ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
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

        {/* OR Divider */}
        <div className="flex items-center gap-3 text-[11px] text-[#7D6C52] font-bold">
          <span className="h-px flex-1 bg-[#E5D7B7]" />
          <span>{t('orContinueWith')}</span>
          <span className="h-px flex-1 bg-[#E5D7B7]" />
        </div>

        {/* Google Sign-In White Button with Google Logo */}
        <button
          type="button"
          onClick={loginWithGoogle}
          className="w-full min-h-[48px] py-3 px-4 rounded-xl border-[1.5px] border-[#E0D3B3] bg-white hover:bg-[#FCF9F1] hover:border-[#C79A3B] text-[#1D1812] font-bold text-sm shadow-xs flex items-center justify-center gap-2.5 transition cursor-pointer"
        >
          <GoogleMark />
          <span>{t('signInGoogle')}</span>
        </button>

        {/* Install Mobile / Desktop App & Official Platform Links Card */}
        <div className="rounded-2xl border border-[#E4D8B9] bg-[#FAF8F2] p-4 shadow-xs space-y-3">
          <div className="leading-snug">
            <div className="font-bold text-sm text-[#1D1710]">Install Mobile / Desktop App</div>
            <div className="text-xs text-[#544A3D] mt-0.5">Play Aviator, Dragon vs Tiger &amp; 11 Auto Games</div>
          </div>
          <div className="flex items-center gap-2.5">
            <PWAInstallButton label={t('installApp')} compact alwaysShow />
            <button
              type="button"
              onClick={() => {
                const url = getPublicAppUrl();
                if (navigator.share) {
                  navigator
                    .share({ title: t('appName'), text: 'Download & Play Aviator + Dragon vs Tiger on WORLDWIN!', url })
                    .catch(() => {});
                } else {
                  navigator.clipboard?.writeText(url);
                  notifyToast(`Link copied (${url}) to share!`, 'green');
                }
              }}
              title={t('share')}
              className="w-11 h-11 rounded-xl border border-[#DFC78E] bg-white flex items-center justify-center text-[#B88422] hover:border-[#B8821D] shadow-xs cursor-pointer transition"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#6E604C] flex items-center gap-1">
              <Globe className="w-3 h-3 text-[#C08B27]" />
              <span>Official WORLDWIN Links</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {OFFICIAL_DOMAINS.map((domainUrl) => {
                const label = domainUrl.replace(/^https?:\/\//, '');
                const isCopied = copiedOfficialUrl === domainUrl;
                return (
                  <div
                    key={domainUrl}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E5D7B7] bg-white px-3 py-1.5 text-xs"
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
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DFC78E] bg-[#FAF8F2] px-2 py-0.5 text-[11px] font-bold text-[#8A5A10] hover:border-[#B8821D] cursor-pointer shrink-0"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Feature Verification Line */}
        <div className="pt-1 flex items-center justify-center gap-2 text-xs text-[#2B241B] font-medium">
          <CheckCircle2 className="w-4 h-4 text-[#C08B27] shrink-0" />
          <span>Instant Game ID · 10 Coin Welcome Bonus · Cloud Wallet</span>
        </div>
      </div>
    </div>
  );
};

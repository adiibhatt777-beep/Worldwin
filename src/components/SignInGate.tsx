import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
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
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  FIREBASE_PROJECT_ID,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  verifyPasswordResetCode,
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
  OFFICIAL_DOMAINS,
} from '../utils/appUrls';
import { casinoSound } from '../utils/sound';
import { PWAInstallButton } from './PWAInstallButton';
import { WorldWinLogo } from './WorldWinLogo';

type EmailSubMode = 'signup' | 'login';
type EmailVerifyMethod = 'otp' | 'firebase_link';

const OTP_CHALLENGE_STORAGE_KEY = 'worldwin_email_otp_challenge';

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

  // --- Forgot Password & Reset State ---
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSentToEmail, setResetSentToEmail] = useState('');
  const [resetOobCode, setResetOobCode] = useState('');
  const [resetOobEmail, setResetOobEmail] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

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

  // Detect Firebase password reset redirect (?mode=resetPassword&oobCode=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const code = params.get('oobCode');
    if (mode === 'resetPassword' && code) {
      setEmailSubMode('login');
      setForgotMode(true);
      setResetOobCode(code);
      verifyPasswordResetCode(auth, code)
        .then((verifiedEmail) => {
          setResetOobEmail(verifiedEmail);
          setEmailInput(verifiedEmail);
        })
        .catch(() => {
          setResetOobCode('');
          setErrorMsg('This password reset link is invalid or expired. Request a fresh link below.');
        });
    }
  }, []);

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
          const ct = resp.headers.get('content-type') || '';
          if (attempt === 1 || ct.includes('application/json')) {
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
        const errText = typeof data?.error === 'string' ? data.error : '';
        if (data?.resendSandboxRestricted || data?.needsEmailConfig || resp.status === 503) {
          setEmailConfigHelp(true);
          setErrorMsg(errText || 'SMTP not configured');
          return;
        }
        if (resp.status >= 500 || !errText) {
          setEmailConfigHelp(true);
          setErrorMsg(errText || 'SMTP not configured');
          return;
        }
        setErrorMsg(errText);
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
      setEmailConfigHelp(true);
      setErrorMsg('SMTP not configured');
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
      notifyToast('Email verified! Opening your Real-Money Game Wallet...', 'green');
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
  const sendFirebaseVerificationForEmail = async (cleanEmail: string) => {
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

    await sendFirebaseVerificationForEmail(cleanEmail);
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
        setErrorMsg('Incorrect email or password. Use "Forgot Password?" below to set a new password, or switch to "Register".');
      } else {
        setErrorMsg(message || 'Could not sign in with Email.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 120) {
      setErrorMsg('Please enter your registered Gmail / Email address.');
      return;
    }

    setBusy(true);
    casinoSound.playChip();
    try {
      auth.languageCode = language;
      const continueUrl =
        typeof window !== 'undefined' && window.location.protocol.startsWith('http')
          ? window.location.origin
          : getPublicAppUrl();
      try {
        await sendPasswordResetEmail(auth, cleanEmail, { url: continueUrl });
      } catch (resetErr: unknown) {
        const rCode =
          typeof resetErr === 'object' && resetErr !== null && 'code' in resetErr
            ? String((resetErr as { code: string }).code)
            : '';
        if (
          rCode === 'auth/unauthorized-continue-uri' ||
          rCode === 'auth/invalid-continue-uri' ||
          rCode === 'auth/missing-continue-uri'
        ) {
          await sendPasswordResetEmail(auth, cleanEmail);
        } else {
          throw resetErr;
        }
      }
      setResetSentToEmail(cleanEmail);
      setResendCooldown(45);
      notifyToast(`Password reset link sent to ${cleanEmail}! Check Inbox & Spam.`, 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);
      if (code === 'auth/user-not-found') {
        setErrorMsg('No account found with this Gmail. Please switch to "Register" to create your profile.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Too many reset requests. Please wait a minute and try again.');
      } else if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setEmailProviderDisabledHelp(true);
        setErrorMsg('Email/Password sign-in is not yet enabled in your Firebase Console.');
      } else {
        setErrorMsg(message || 'Could not send password reset email.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOobPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!resetOobCode) return;
    if (resetNewPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setErrorMsg('New password and Confirm password do not match.');
      return;
    }

    setBusy(true);
    casinoSound.playChip();
    try {
      await confirmPasswordReset(auth, resetOobCode, resetNewPassword);
      const targetEmail = (resetOobEmail || emailInput).trim().toLowerCase();
      if (typeof window !== 'undefined') {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('mode');
        nextUrl.searchParams.delete('oobCode');
        nextUrl.searchParams.delete('apiKey');
        nextUrl.searchParams.delete('lang');
        window.history.replaceState({}, '', nextUrl.pathname + nextUrl.search);
      }

      if (targetEmail) {
        try {
          await signInWithEmailAndPassword(auth, targetEmail, resetNewPassword);
          casinoSound.playWin();
          notifyToast('Password updated & logged into your profile!', 'green');
          return;
        } catch {
          // Fall through to pre-filled login form if auto-login needs manual tap
        }
      }

      setEmailInput(targetEmail);
      setEmailPassword('');
      setResetOobCode('');
      setResetOobEmail('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setForgotMode(false);
      setResetSentToEmail('');
      setEmailSubMode('login');
      casinoSound.playWin();
      notifyToast('Password updated! Login now with your new password.', 'green');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
      const message = err instanceof Error ? err.message : String(err);
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        setResetOobCode('');
        setErrorMsg('Reset link expired or already used. Enter your Gmail below to send a new reset link.');
      } else if (code === 'auth/weak-password') {
        setErrorMsg('Password is too weak. Use at least 6 characters.');
      } else {
        setErrorMsg(message || 'Could not update password.');
      }
    } finally {
      setBusy(false);
    }
  };

  const strengthScore = getPasswordStrength(emailPassword);
  const strengthSegmentColor = (idx: number) => {
    if (idx >= strengthScore) return 'bg-[#173A2C]';
    if (strengthScore === 1) return 'bg-red-500';
    if (strengthScore === 2) return 'bg-amber-400';
    if (strengthScore === 3) return 'bg-[#E5C16C]';
    return 'bg-emerald-400';
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-3 sm:p-6 lg:p-10 bg-[#06130F] text-[#F5EFE0] overflow-x-hidden">
      {/* Deep Emerald-Obsidian Ambient Salon Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 50% 0%, rgba(16,185,129,0.16) 0%, rgba(11,32,25,0.92) 48%, #040D0A 100%)',
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle at 82% 18%, rgba(229,193,108,0.14) 0%, transparent 40%), radial-gradient(circle at 12% 88%, rgba(16,185,129,0.14) 0%, transparent 45%)',
        }}
      />

      {/* Responsive Container: Mobile Auth-First, Desktop 12-Col Salon Split */}
      <div className="relative z-10 w-full max-w-[460px] lg:max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Showcase Column on Desktop / Below Auth on Mobile */}
        <div className="order-2 lg:order-1 lg:col-span-5 rounded-2xl border border-[#E5C16C]/25 bg-gradient-to-b from-[#0D241C] to-[#071611] p-5 sm:p-6 shadow-[0_20px_55px_rgba(0,0,0,0.55)] flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="hidden lg:flex flex-col items-center text-center pb-4 border-b border-[#E5C16C]/15">
              <WorldWinLogo variant="crown3d" theme="dark" size="md" align="center" subtitle="Royal Emerald Salon" />
              <p className="mt-2.5 text-xs text-[#B4C4BA] leading-relaxed">{t('signInRequired')}</p>
            </div>

            {/* Clean Typographic Feature Highlights (No Pill Clutter) */}
            <div className="divide-y divide-[#E5C16C]/15 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#B4C4BA] font-medium">Wallet Rate</span>
                <span className="font-mono-num font-bold text-[#F2D37D]">1:1 Real Money Coins</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#B4C4BA] font-medium">Live Auto Arena</span>
                <span className="font-semibold text-emerald-300">11 Synced Tables</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#B4C4BA] font-medium">Account Access</span>
                <span className="font-semibold text-[#F5EFE0]">Gmail Code &amp; Google</span>
              </div>
            </div>

            <div className="pt-1 space-y-2.5">
              <div className="leading-snug">
                <div className="font-bold text-sm text-[#F5EFE0]">Install Mobile / Desktop App</div>
                <div className="text-xs text-[#9AB0A3] mt-0.5">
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
                  className="w-10 h-10 rounded-xl border border-[#E5C16C]/30 bg-[#071611] hover:border-[#E5C16C]/65 flex items-center justify-center text-[#F2D37D] cursor-pointer transition shrink-0"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[#E5C16C]/15">
            <div className="text-[11px] font-bold text-[#9AB0A3] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#F2D37D]" />
              <span>Official WORLDWIN Links</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {OFFICIAL_DOMAINS.map((domainUrl) => {
                const label = domainUrl.replace(/^https?:\/\//, '');
                const isCopied = copiedOfficialUrl === domainUrl;
                return (
                  <div
                    key={domainUrl}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E5C16C]/20 bg-[#05100C] px-3 py-1.5 text-xs"
                  >
                    <a
                      href={domainUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#F2D37D] hover:underline truncate"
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
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5C16C]/25 bg-[#0D241C] px-2.5 py-1 text-[11px] font-bold text-[#F5EFE0] hover:border-[#E5C16C]/60 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-[#F2D37D]" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Main Auth Card (Register / Login + Email Code + Google Sign-In) */}
        <div className="order-1 lg:order-2 lg:col-span-7 rounded-2xl border border-[#E5C16C]/35 bg-[#0B2019]/95 shadow-[0_22px_60px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col justify-between">
          <div>
            {/* Compact Top Bar: Brand + Welcome Bonus + Language Switcher */}
            <div className="flex items-center justify-between gap-2 px-4 sm:px-6 pt-4 pb-3 border-b border-[#E5C16C]/15 bg-[#071611]/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <WorldWinLogo variant="crown3d" theme="dark" size="sm" align="left" showWordmark={false} />
                <div className="min-w-0">
                  <div className="font-display font-extrabold text-sm sm:text-base tracking-wider text-[#F2D37D] truncate">
                    {t('appName')}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300 truncate">
                    <Coins className="w-3.5 h-3.5 text-[#F2D37D] shrink-0" />
                    <span className="truncate">{t('welcomeBonusTag')}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-0.5 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] p-1 shrink-0">
                <Globe className="w-3.5 h-3.5 text-[#E5C16C] ml-1 shrink-0" />
                {(['en', 'ur', 'hi'] as LanguageCode[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold uppercase transition cursor-pointer ${
                      language === lang
                        ? 'bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] text-[#140E04]'
                        : 'text-[#B4C4BA] hover:text-[#F5EFE0]'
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
                <div className="rounded-2xl border border-[#E5C16C]/30 bg-[#05100C] p-5 space-y-4 text-center">
                  <MailCheck className="w-11 h-11 text-emerald-400 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-extrabold text-[#F2D37D]">
                      Verify Your Email Inbox
                    </h3>
                    <p className="text-xs text-[#B4C4BA] leading-relaxed">
                      We sent a verification email to{' '}
                      <strong className="font-mono-num text-[#F5EFE0]">{firebaseUser.email}</strong>. Open the email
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
                    className="w-full min-h-[48px] py-2.5 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 text-[#140E04] font-extrabold text-sm shadow-lg cursor-pointer hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{busy ? 'CHECKING...' : "I've Verified — Open Game ID"}</span>
                  </button>

                  <div className="flex items-center justify-between gap-2 text-xs pt-1">
                    <button
                      type="button"
                      disabled={busy || resendCooldown > 0}
                      onClick={handleResendFirebaseVerificationEmail}
                      className="inline-flex items-center gap-1 font-bold text-[#F2D37D] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={logout}
                      className="font-bold text-rose-400 hover:underline cursor-pointer"
                    >
                      Change Email
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Segmented 2-Tab Navigation Header: Register | Login */}
                <div className="grid grid-cols-2 border-b border-[#E5C16C]/15 px-4 sm:px-6 bg-[#081A14]/60">
                  <button
                    type="button"
                    onClick={() => {
                      setEmailSubMode('signup');
                      setForgotMode(false);
                      setResetSentToEmail('');
                      clearAlerts();
                    }}
                    className={`min-h-[48px] flex items-center justify-center gap-2 text-sm sm:text-base transition cursor-pointer border-b-[3px] whitespace-nowrap ${
                      emailSubMode === 'signup'
                        ? 'border-[#E5C16C] text-[#F2D37D] font-bold'
                        : 'border-transparent text-[#9AB0A3] hover:text-[#F5EFE0] font-semibold'
                    }`}
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>{t('registerTab')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEmailSubMode('login');
                      setForgotMode(false);
                      setResetSentToEmail('');
                      clearAlerts();
                    }}
                    className={`min-h-[48px] flex items-center justify-center gap-2 text-sm sm:text-base transition cursor-pointer border-b-[3px] whitespace-nowrap ${
                      emailSubMode === 'login'
                        ? 'border-[#E5C16C] text-[#F2D37D] font-bold'
                        : 'border-transparent text-[#9AB0A3] hover:text-[#F5EFE0] font-semibold'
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
                      <p className="text-xs font-medium text-[#B4C4BA]">
                        Gmail / Email Register · Real-Money Coin Wallet
                      </p>

                      {/* Gmail Input Row + Send Code (in Code register mode) */}
                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center pl-3.5 pr-1.5 gap-2 transition">
                        <Mail className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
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
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                        {emailVerifyMethod === 'otp' && (
                          <button
                            type="button"
                            disabled={sendingCode || busy || resendCooldown > 0}
                            onClick={requestEmailCode}
                            className="shrink-0 min-h-[36px] px-3.5 rounded-lg bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 text-[#140E04] hover:brightness-105 font-extrabold text-xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {sendingCode
                              ? 'Sending...'
                              : resendCooldown > 0
                                ? `${resendCooldown}s`
                                : t('sendEmailCode')}
                          </button>
                        )}
                      </div>

                      {/* Method Sub-Switch Row */}
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl border border-[#E5C16C]/15 bg-[#05100C] text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setEmailVerifyMethod('otp');
                            clearAlerts();
                          }}
                          className={`inline-flex items-center justify-center gap-2 py-2 px-2 rounded-lg transition cursor-pointer whitespace-nowrap ${
                            emailVerifyMethod === 'otp'
                              ? 'bg-[#123326] text-[#F2D37D] font-bold border border-[#E5C16C]/35'
                              : 'text-[#9AB0A3] hover:text-[#F5EFE0] font-medium'
                          }`}
                        >
                          <span className="font-mono-num text-[10px] font-extrabold">123</span>
                          <span className="truncate">{t('codeRegisterTab')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEmailVerifyMethod('firebase_link');
                            clearAlerts();
                          }}
                          className={`inline-flex items-center justify-center gap-2 py-2 px-2 rounded-lg transition cursor-pointer whitespace-nowrap ${
                            emailVerifyMethod === 'firebase_link'
                              ? 'bg-[#123326] text-[#F2D37D] font-bold border border-[#E5C16C]/35'
                              : 'text-[#9AB0A3] hover:text-[#F5EFE0] font-medium'
                          }`}
                        >
                          <span className="text-[10px] font-extrabold">••</span>
                          <span className="truncate">{t('passwordRegisterTab')}</span>
                        </button>
                      </div>

                      {/* 6-Digit Gmail Code Box (in Code register mode) */}
                      {emailVerifyMethod === 'otp' && (
                        <div className="space-y-2">
                          {codeSentToEmail && (
                            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
                              <MailCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                              <span>
                                Code sent to <strong className="font-mono-num text-white">{codeSentToEmail}</strong> — check Gmail &amp; enter below.
                              </span>
                            </div>
                          )}

                          <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center pl-3.5 pr-1.5 gap-2 transition">
                            <KeyRound className="w-4 h-4 text-[#E5C16C] shrink-0" />
                            <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              required
                              placeholder="Enter 6-digit Gmail code"
                              value={emailOtpCode}
                              onChange={(e) => setEmailOtpCode(e.target.value.replace(/[^\d]/g, ''))}
                              className="flex-1 min-w-0 bg-transparent font-mono-num text-sm font-bold tracking-widest text-[#F5EFE0] placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-[#70887C] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handlePasteOtpCode}
                              className="shrink-0 min-h-[36px] px-3 rounded-lg bg-[#102B21] hover:bg-[#173A2D] border border-[#E5C16C]/30 text-[#F2D37D] font-bold text-xs cursor-pointer transition whitespace-nowrap"
                            >
                              Paste
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Password Input Row */}
                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center pl-3.5 pr-1 gap-2 transition">
                        <Lock className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={64}
                          placeholder="Enter password (min 6 chars)"
                          value={emailPassword}
                          onChange={(e) => setEmailPassword(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#E5C16C] hover:text-[#FFF7DF] cursor-pointer shrink-0"
                        >
                          {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>

                      {/* 4-Segment Password Strength Meter */}
                      <div className="flex items-center gap-3 px-0.5">
                        <span className="text-xs font-medium text-[#9AB0A3] shrink-0">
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
                      <div className="flex items-start gap-2.5 pt-0.5 text-xs text-[#B4C4BA] leading-relaxed">
                        <input
                          id="worldwin-agreement-check"
                          type="checkbox"
                          checked={agreedTerms}
                          onChange={(e) => setAgreedTerms(e.target.checked)}
                          className="mt-0.5 w-4 h-4 rounded accent-[#D9A744] cursor-pointer shrink-0"
                        />
                        <label htmlFor="worldwin-agreement-check" className="cursor-pointer select-none">
                          {t('agreeTermsPrefix')}{' '}
                          <button
                            type="button"
                            onClick={() => setShowAgreementModal(true)}
                            className="text-[#F2D37D] hover:underline font-semibold cursor-pointer"
                          >
                            «{t('userAgreementLink')}»
                          </button>
                        </label>
                      </div>

                      {/* Primary Champagne Gold Register CTA */}
                      <button
                        type="submit"
                        disabled={busy || sendingCode}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/45 hover:brightness-105 active:scale-[0.99] text-[#140E04] font-extrabold text-base shadow-[0_10px_26px_rgba(217,167,68,0.25)] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition"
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
                  ) : forgotMode && resetOobCode ? (
                    <form onSubmit={handleConfirmOobPasswordReset} className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F2D37D]">
                          Set New Password {resetOobEmail ? `(${resetOobEmail})` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setResetOobCode('');
                            setForgotMode(false);
                            clearAlerts();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#9AB0A3] hover:text-[#F5EFE0] cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{t('backToLogin')}</span>
                        </button>
                      </div>

                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center pl-3.5 pr-1 gap-2 transition">
                        <Lock className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                        <input
                          type={showResetPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={64}
                          placeholder="Enter new password (min 6 chars)"
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetPassword((prev) => !prev)}
                          aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#E5C16C] hover:text-[#FFF7DF] cursor-pointer shrink-0"
                        >
                          {showResetPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>

                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center px-3.5 gap-2 transition">
                        <KeyRound className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                        <input
                          type={showResetPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={64}
                          placeholder="Confirm new password"
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/45 hover:brightness-105 active:scale-[0.99] text-[#140E04] font-extrabold text-base shadow-[0_10px_26px_rgba(217,167,68,0.25)] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition"
                      >
                        <span>{busy ? 'Updating Password...' : 'Save New Password & Login'}</span>
                      </button>
                    </form>
                  ) : forgotMode ? (
                    <form onSubmit={handleSendPasswordReset} className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F2D37D]">{t('resetPasswordTitle')}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotMode(false);
                            setResetSentToEmail('');
                            clearAlerts();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#9AB0A3] hover:text-[#F5EFE0] cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{t('backToLogin')}</span>
                        </button>
                      </div>

                      <p className="text-xs text-[#B4C4BA] leading-relaxed">
                        Enter your registered Gmail / Email. We will send a password reset link so you can set a new
                        password and login to your existing Game Profile &amp; Wallet.
                      </p>

                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center px-3.5 gap-2 transition">
                        <Mail className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                        <input
                          type="email"
                          required
                          maxLength={120}
                          placeholder="Please enter registered Gmail / Email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                      </div>

                      {resetSentToEmail && (
                        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 p-3 text-xs text-emerald-100 space-y-1.5">
                          <div className="flex items-center gap-2 font-bold text-emerald-300">
                            <MailCheck className="w-4 h-4 shrink-0" />
                            <span>Reset Email Sent to {resetSentToEmail}</span>
                          </div>
                          <p className="text-[#DCE7E0] leading-relaxed">
                            Open Gmail (check Inbox &amp; Spam), click the reset link to set your new password, then tap{' '}
                            <strong>{t('backToLogin')}</strong> and sign in with your new password.
                          </p>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy || (Boolean(resetSentToEmail) && resendCooldown > 0)}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/45 hover:brightness-105 active:scale-[0.99] text-[#140E04] font-extrabold text-sm sm:text-base shadow-[0_10px_26px_rgba(217,167,68,0.25)] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition"
                      >
                        <KeyRound className="w-4 h-4 shrink-0" />
                        <span>
                          {busy
                            ? 'Sending Reset Link...'
                            : resetSentToEmail && resendCooldown > 0
                              ? `Resend in ${resendCooldown}s`
                              : resetSentToEmail
                                ? 'Resend Password Reset Email'
                                : t('sendResetEmailBtn')}
                        </span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleEmailLogin} className="space-y-3.5">
                      <p className="text-xs font-medium text-[#B4C4BA]">
                        Login with your registered Gmail / Email &amp; Password
                      </p>

                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center px-3.5 gap-2 transition">
                        <Mail className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                        <input
                          type="email"
                          required
                          maxLength={120}
                          placeholder="Please enter Gmail / Email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                      </div>

                      <div className="h-12 rounded-xl border border-[#E5C16C]/25 bg-[#05100C] focus-within:border-[#E5C16C] focus-within:ring-2 focus-within:ring-[#E5C16C]/20 flex items-center pl-3.5 pr-1 gap-2 transition">
                        <Lock className="w-4 h-4 text-[#E5C16C] shrink-0" />
                        <span className="text-rose-400 font-bold text-sm leading-none shrink-0">*</span>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={64}
                          placeholder="Enter password"
                          value={emailPassword}
                          onChange={(e) => setEmailPassword(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-sm text-[#F5EFE0] placeholder:text-[#70887C] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#E5C16C] hover:text-[#FFF7DF] cursor-pointer shrink-0"
                        >
                          {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>

                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setForgotMode(true);
                            setResetSentToEmail('');
                            clearAlerts();
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F2D37D] hover:underline cursor-pointer py-0.5"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{t('forgotPassword')}</span>
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/45 hover:brightness-105 active:scale-[0.99] text-[#140E04] font-extrabold text-base shadow-[0_10px_26px_rgba(217,167,68,0.25)] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition"
                      >
                        <span>{busy ? 'Signing in...' : t('emailLoginBtn')}</span>
                      </button>
                    </form>
                  )}

                  {/* Error & Setup Guidance Panels */}
                  {errorMsg && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 text-xs text-rose-100 space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span className="font-semibold">{errorMsg}</span>
                      </div>

                      {emailConfigHelp && (
                        <div className="text-[11px] text-[#F5EFE0] bg-[#071611] rounded-lg p-2.5 space-y-2 border border-[#E5C16C]/25">
                          <p className="font-bold text-[#F2D37D]">
                            6-Digit Email Code Server Setup ({typeof window !== 'undefined' ? window.location.hostname : 'Host'}):
                          </p>
                          <p className="text-[#B4C4BA]">
                            Set <code className="font-mono font-bold text-[#F5EFE0]">SMTP_HOST</code>,{' '}
                            <code className="font-mono font-bold text-[#F5EFE0]">SMTP_PORT</code>,{' '}
                            <code className="font-mono font-bold text-[#F5EFE0]">SMTP_USER</code>, and{' '}
                            <code className="font-mono font-bold text-[#F5EFE0]">SMTP_PASS</code> in deployment environment variables and redeploy.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setEmailVerifyMethod('firebase_link');
                              clearAlerts();
                            }}
                            className="w-full py-2 px-3 rounded-lg bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 text-[#140E04] font-bold cursor-pointer hover:brightness-105 text-center"
                          >
                            Verify Gmail Right Now via Firebase Link (No SMTP Needed) →
                          </button>
                        </div>
                      )}

                      {emailProviderDisabledHelp && (
                        <div className="text-[11px] text-[#F5EFE0] bg-[#071611] rounded-lg p-2.5 space-y-1.5 border border-[#E5C16C]/25">
                          <p className="font-bold text-[#F2D37D]">Enable Email/Password in Firebase Console:</p>
                          <p className="text-[#B4C4BA]">1. Open Authentication → Sign-in method → Enable Email/Password.</p>
                          <p className="text-[#B4C4BA]">2. Save, then return here to complete creating your Game ID.</p>
                          <a
                            href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#F2D37D] font-bold underline"
                          >
                            <span>Open Firebase Auth Providers</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}

                      {unauthorizedDomainHelp && (
                        <div className="text-[11px] text-[#F5EFE0] bg-[#071611] rounded-lg p-2.5 space-y-1.5 border border-[#E5C16C]/25">
                          <p className="font-bold text-[#F2D37D]">Authorize Domains in Firebase Console:</p>
                          <p className="text-[#B4C4BA]">
                            Add{' '}
                            <code className="font-mono font-bold text-[#F5EFE0]">
                              {typeof window !== 'undefined' ? window.location.hostname : 'worldwin447.com'}
                            </code>
                            , <code className="font-mono font-bold text-[#F5EFE0]">worldwin447.com</code>, and{' '}
                            <code className="font-mono font-bold text-[#F5EFE0]">worldwin447.pk</code> under Authentication →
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
                              className="inline-flex items-center gap-1 rounded-md border border-[#E5C16C]/30 bg-[#0D241C] px-2 py-1 text-[11px] font-bold text-[#F2D37D] cursor-pointer"
                            >
                              {copiedDomain ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedDomain ? 'Domain Copied' : 'Copy Current Domain'}</span>
                            </button>
                            <a
                              href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#F2D37D] font-bold underline"
                            >
                              <span>Open Authorized Domains</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bottom Google Sign-In Section */}
                  <div className="pt-2 space-y-3">
                    <div className="flex items-center gap-3 text-xs text-[#9AB0A3] font-medium">
                      <span className="h-px flex-1 bg-[#E5C16C]/20" />
                      <span>{t('orContinueWith')}</span>
                      <span className="h-px flex-1 bg-[#E5C16C]/20" />
                    </div>

                    <button
                      type="button"
                      onClick={loginWithGoogle}
                      aria-label={t('signInGoogle')}
                      className="w-full min-h-[46px] rounded-xl border border-[#E5C16C]/30 bg-[#FAF7EE] hover:bg-white text-[#14171A] font-bold text-sm shadow-md active:scale-[0.99] flex items-center justify-center gap-2.5 transition cursor-pointer"
                    >
                      <GoogleMark />
                      <span>{t('signInGoogle')}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 18+ User Agreement Dialog */}
      {showAgreementModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAgreementModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E5C16C]/35 bg-gradient-to-b from-[#0E241C] to-[#06140F] p-5 text-[#F5EFE0] shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5C16C]/20 pb-2.5">
              <h3 className="font-bold text-base text-[#F2D37D]">WORLDWIN 18+ User Agreement</h3>
              <button
                type="button"
                onClick={() => setShowAgreementModal(false)}
                aria-label="Close User Agreement"
                className="w-9 h-9 rounded-lg hover:bg-[#133529] flex items-center justify-center text-[#B4C4BA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#DCE7E0] space-y-2 leading-relaxed">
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
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 text-[#140E04] font-extrabold text-sm hover:brightness-105 cursor-pointer"
            >
              I Agree (18+)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

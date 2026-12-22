import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle, Mail } from 'lucide-react';
import { ApiError, apiFetch, AuthUser, UserRole } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import { PasswordInput } from '../components/PasswordInput';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

interface PortalAuthPageProps {
  portal: UserRole;
  mode: AuthMode;
}

const PORTAL_META: Record<
  UserRole,
  { title: string; subtitle: string; slug: string; accentClass: string; badgeClass: string; storyTitle: string; storyText: string }
> = {
  FARMER: {
    title: 'Farmer Portal',
    subtitle: 'Manage farms, smart irrigation, crops, QR identity, and buyer discovery.',
    slug: 'farmer',
    accentClass: 'bg-agri-600 hover:bg-agri-700 text-white',
    badgeClass: 'bg-agri-100 text-agri-800',
    storyTitle: 'Grow with confidence.',
    storyText: 'Bring your farm details and growing plans together in one connected agriculture platform.',
  },
  BUYER: {
    title: 'Business Buyer Portal',
    subtitle: 'Publish procurement requirements, discover produce, negotiate, and manage orders.',
    slug: 'buyer',
    accentClass: 'bg-stone-900 hover:bg-stone-800 text-white',
    badgeClass: 'bg-amber-100 text-amber-800',
    storyTitle: 'Source closer to the field.',
    storyText: 'Build stronger produce relationships with a clearer path from farm to market.',
  },
  CONSUMER: {
    title: 'Consumer Portal',
    subtitle: 'Explore agricultural products, farm stories, and Farm-to-Family QR journeys.',
    slug: 'consumer',
    accentClass: 'bg-emerald-700 hover:bg-emerald-800 text-white',
    badgeClass: 'bg-emerald-100 text-emerald-800',
    storyTitle: 'Know where good food begins.',
    storyText: 'Explore farm stories and follow produce journeys as AGROVERSE opens up the food chain.',
  },
};

const BUYER_CATEGORIES = [
  { value: 'RETAILER', label: 'Retailer' },
  { value: 'WHOLESALER', label: 'Wholesaler' },
  { value: 'HOTEL', label: 'Hotel / Hospitality' },
  { value: 'PROCESSOR', label: 'Food Processor' },
  { value: 'INSTITUTION', label: 'Institution' },
  { value: 'OTHER', label: 'Other Business' },
];

export function PortalAuthPage({ portal, mode }: PortalAuthPageProps) {
  const meta = PORTAL_META[portal];
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const navigationToken = (location.state as { verificationToken?: string } | null)?.verificationToken;
  const { refreshUser } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [farmName, setFarmName] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');

  const [businessName, setBusinessName] = useState('');
  const [buyerCategory, setBuyerCategory] = useState('RETAILER');
  const [contactPerson, setContactPerson] = useState('');
  const [businessLocation, setBusinessLocation] = useState('');

  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);

  const [tokenInput, setTokenInput] = useState(searchParams.get('token') || navigationToken || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Array<{ field: string; message: string }>>([]);
  const [mismatchRole, setMismatchRole] = useState<UserRole | null>(null);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [devOutboxMsg, setDevOutboxMsg] = useState<string | null>(null);
  const [devVerificationToken, setDevVerificationToken] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setFieldErrors([]);
    setMismatchRole(null);
    setSuccessMsg(null);
    setDevOutboxMsg(null);
    setDevVerificationToken(null);
    const urlToken = searchParams.get('token') || navigationToken;
    if (urlToken) setTokenInput(urlToken);
  }, [portal, mode, searchParams, navigationToken]);

  async function getDevOutboxTokenSnapshot(
    recipientEmail: string,
    purpose: 'VERIFICATION' | 'PASSWORD_RESET'
  ): Promise<Set<string> | null> {
    try {
      const data = await apiFetch<{
        messages: Array<{ recipient: string; purpose: string; token: string; actionUrl: string }>;
      }>('/api/auth/dev-outbox');
      return new Set(
        data.messages
          .filter((message) => message.recipient === recipientEmail.toLowerCase() && message.purpose === purpose)
          .map((message) => message.token)
      );
    } catch {
      return null;
    }
  }

  async function fetchLatestDevToken(
    recipientEmail: string,
    purpose: 'VERIFICATION' | 'PASSWORD_RESET',
    previousTokens?: Set<string> | null
  ) {
    try {
      const data = await apiFetch<{
        messages: Array<{ recipient: string; purpose: string; token: string; actionUrl: string }>;
      }>('/api/auth/dev-outbox');
      const match = [...data.messages]
        .reverse()
        .find((m) =>
          m.recipient === recipientEmail.toLowerCase() &&
          m.purpose === purpose &&
          previousTokens !== null &&
          (previousTokens === undefined || !previousTokens.has(m.token))
        );
      if (match) {
        setDevOutboxMsg(`Dev Outbox Token (${purpose}): ${match.token}`);
        if (purpose === 'VERIFICATION') setDevVerificationToken(match.token);
        return true;
      }
      setDevOutboxMsg(null);
      if (purpose === 'VERIFICATION') setDevVerificationToken(null);
      return false;
    } catch {
      // Dev outbox disabled in production
      setDevOutboxMsg(null);
      if (purpose === 'VERIFICATION') setDevVerificationToken(null);
      return false;
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors([]);
    setMismatchRole(null);
    setSuccessMsg(null);

    try {
      if (mode === 'login') {
        const res = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, portal, rememberMe }),
        });
        await refreshUser();
        if (!res.user.onboardingCompleted) {
          navigate(`/${meta.slug}/onboarding`);
        } else {
          navigate(`/${meta.slug}/dashboard`);
        }
        return;
      }

      if (mode === 'register') {
        const previousVerificationTokens = await getDevOutboxTokenSnapshot(email, 'VERIFICATION');
        let payload: Record<string, unknown> = {
          fullName,
          email,
          phone,
          password,
          confirmPassword,
          acceptTerms,
          acceptPrivacy,
        };

        if (portal === 'FARMER') {
          payload = { ...payload, farmName, city, district, state: stateName };
        } else if (portal === 'BUYER') {
          payload = {
            ...payload,
            businessName,
            buyerCategory,
            contactPerson,
            businessLocation,
          };
        }

        const res = await apiFetch<{ message: string }>(`/api/auth/register/${meta.slug}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(res.message);
        setPendingVerifyEmail(email);
        await fetchLatestDevToken(email, 'VERIFICATION', previousVerificationTokens);
        return;
      }

      if (mode === 'verify') {
        const res = await apiFetch<{ message: string }>('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ token: tokenInput }),
        });
        setSuccessMsg(res.message);
        return;
      }

      if (mode === 'forgot') {
        const previousResetTokens = await getDevOutboxTokenSnapshot(email, 'PASSWORD_RESET');
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setSuccessMsg(res.message);
        await fetchLatestDevToken(email, 'PASSWORD_RESET', previousResetTokens);
        return;
      }

      if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: tokenInput, password, confirmPassword }),
        });
        setSuccessMsg(res.message);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.details) setFieldErrors(err.details);
        if (err.code === 'PORTAL_ROLE_MISMATCH' && err.actualRole) {
          setMismatchRole(err.actualRole);
        }
        if (err.code === 'PENDING_VERIFICATION') {
          setPendingVerifyEmail(email);
        }
      } else {
        setError('Unable to complete request. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!pendingVerifyEmail) return;
    setSubmitting(true);
    setError(null);
    setDevOutboxMsg(null);
    setDevVerificationToken(null);
    try {
      const previousVerificationTokens = await getDevOutboxTokenSnapshot(pendingVerifyEmail, 'VERIFICATION');
      const res = await apiFetch<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: pendingVerifyEmail }),
      });
      setSuccessMsg(res.message);
      await fetchLatestDevToken(pendingVerifyEmail, 'VERIFICATION', previousVerificationTokens);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={`auth-page auth-page--${meta.slug} auth-page--${mode}`}>
      <header className="auth-header">
        <div className="auth-header__inner">
          <BrandLogo />
          <Link
            to="/"
            className="auth-back"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Portal Selection
          </Link>
        </div>
      </header>

      <main className="auth-main">
        <div className="auth-layout">
          <aside className={`auth-story auth-story--${meta.slug}`}>
            <div className="auth-story__content">
              <span className="auth-story__eyebrow"><span /> Smart Agriculture. Connected Future.</span>
              <h2>{meta.storyTitle}</h2>
              <p>{meta.storyText}</p>
              <div className="auth-story__note"><CheckCircle2 aria-hidden="true" /> One connected ecosystem for farms, buyers and families.</div>
            </div>
          </aside>

          <section className="auth-card">
          <div className="auth-card__heading">
            <span className={`auth-badge auth-badge--${meta.slug} ${meta.badgeClass}`}>
              {meta.title}
            </span>
            <h1 className="auth-card__title">
              {mode === 'login' && `${meta.title} Sign In`}
              {mode === 'register' && `${meta.title} Registration`}
              {mode === 'forgot' && 'Forgot Password'}
              {mode === 'reset' && 'Reset Password'}
              {mode === 'verify' && 'Verify Your Email'}
            </h1>
            <p className="auth-card__subtitle">{meta.subtitle}</p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium">{error}</p>
                  {fieldErrors.length > 0 && (
                    <ul className="mt-1.5 list-disc pl-4 space-y-0.5 text-xs">
                      {fieldErrors.map((fe, idx) => (
                        <li key={idx}>{fe.message}</li>
                      ))}
                    </ul>
                  )}
                  {mismatchRole && (
                    <Link
                      to={`/${mismatchRole.toLowerCase()}/login`}
                      className="mt-2 inline-block font-semibold underline hover:text-red-950"
                    >
                      Go to {PORTAL_META[mismatchRole].title} Sign In &rarr;
                    </Link>
                  )}
                  {pendingVerifyEmail && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        className="font-semibold underline hover:text-red-950"
                      >
                        Resend verification email
                      </button>
                      <Link
                        to={`/${meta.slug}/verify-email`}
                        state={devVerificationToken ? { verificationToken: devVerificationToken } : undefined}
                        className="font-semibold underline hover:text-red-950"
                      >
                        Enter verification token &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-agri-200 bg-agri-50 p-4 text-sm text-agri-900"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-agri-600 mt-0.5" aria-hidden="true" />
                <div className="space-y-2">
                  <p className="font-medium">{successMsg}</p>
                  {devOutboxMsg && (
                    <p className="rounded bg-white/80 p-2 font-mono text-xs break-all border border-agri-200">
                      {devOutboxMsg}
                    </p>
                  )}
                  {devVerificationToken && (mode === 'register' || mode === 'login') && (
                    <Link
                      to={`/${meta.slug}/verify-email`}
                      state={{ verificationToken: devVerificationToken }}
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <Mail className="h-4 w-4" aria-hidden="true" /> Verify Email Now &rarr;
                    </Link>
                  )}
                  {(mode === 'verify' || mode === 'reset') && (
                    <Link
                      to={`/${meta.slug}/login`}
                      className="inline-block font-semibold underline"
                    >
                      Proceed to Sign In &rarr;
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === 'register' && (
              <section className="auth-field-group auth-personal-fields">
                <h2>Personal Information</h2>
                <div className="auth-field-grid">
                  <div className="auth-field auth-field--wide">
                    <label htmlFor="fullName">Full Name</label>
                    <input id="fullName" type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your full name" />
                  </div>
                  <div className="auth-field auth-field--wide">
                    <label htmlFor="email">Email Address</label>
                    <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                  </div>
                  <div className="auth-field auth-field--wide">
                    <label htmlFor="phone">Mobile Number {portal === 'CONSUMER' ? '(Optional)' : ''}</label>
                    <input id="phone" type="tel" required={portal !== 'CONSUMER'} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
                  </div>
                </div>
              </section>
            )}

            {(mode === 'login' || mode === 'forgot') && (
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-stone-700 mb-1">
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm shadow-sm focus:border-agri-600 focus:outline-none focus:ring-2 focus:ring-agri-600/20"
                />
              </div>
            )}

            {mode === 'register' && portal === 'FARMER' && (
              <section className="auth-field-group">
                <h2>
                  Farm Details
                </h2>
                <div>
                  <label htmlFor="farmName" className="block text-sm font-medium text-stone-700 mb-1">
                    Farm Name (Optional)
                  </label>
                  <input
                    id="farmName"
                    type="text"
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    placeholder="Green Valley Farm"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="city" className="block text-xs font-medium text-stone-700 mb-1">
                      City / Village
                    </label>
                    <input
                      id="city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="district" className="block text-xs font-medium text-stone-700 mb-1">
                      District
                    </label>
                    <input
                      id="district"
                      type="text"
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="stateName" className="block text-xs font-medium text-stone-700 mb-1">
                      State
                    </label>
                    <input
                      id="stateName"
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </section>
            )}

            {mode === 'register' && portal === 'BUYER' && (
              <section className="auth-field-group">
                <h2>
                  Business Organization Details
                </h2>
                <div>
                  <label htmlFor="businessName" className="block text-sm font-medium text-stone-700 mb-1">
                    Business / Organization Name
                  </label>
                  <input
                    id="businessName"
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="FreshMart Procurement Pvt Ltd"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="buyerCategory" className="block text-xs font-medium text-stone-700 mb-1">
                      Buyer Category
                    </label>
                    <select
                      id="buyerCategory"
                      value={buyerCategory}
                      onChange={(e) => setBuyerCategory(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    >
                      {BUYER_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="contactPerson" className="block text-xs font-medium text-stone-700 mb-1">
                      Authorized Contact Person
                    </label>
                    <input
                      id="contactPerson"
                      type="text"
                      required
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="businessLocation" className="block text-sm font-medium text-stone-700 mb-1">
                    Business Location
                  </label>
                  <input
                    id="businessLocation"
                    type="text"
                    required
                    value={businessLocation}
                    onChange={(e) => setBusinessLocation(e.target.value)}
                    placeholder="City, State"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm"
                  />
                </div>
              </section>
            )}

            {(mode === 'verify' || mode === 'reset') && (
              <div>
                <label htmlFor="tokenInput" className="block text-sm font-medium text-stone-700 mb-1">
                  {mode === 'verify' ? 'Verification Token' : 'Password Reset Token'}
                </label>
                <input
                  id="tokenInput"
                  type="text"
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste the token from your email / dev outbox"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 font-mono text-xs shadow-sm focus:border-agri-600 focus:outline-none"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <PasswordInput
                id="password"
                label={mode === 'reset' ? 'New Password' : 'Password'}
                value={password}
                onChange={setPassword}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="••••••••"
              />
            )}

            {(mode === 'register' || mode === 'reset') && (
              <PasswordInput
                id="confirmPassword"
                label="Confirm Password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                autoComplete="new-password"
                placeholder="••••••••"
              />
            )}

            {mode === 'login' && (
              <div className="auth-options">
                <label className="inline-flex items-center gap-2 text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-agri-600 focus:ring-agri-600"
                  />
                  Remember me
                </label>
                <Link
                  to={`/${meta.slug}/forgot-password`}
                  className="font-medium text-agri-700 hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>
            )}

            {mode === 'register' && (
              <div className="auth-terms">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-agri-600 focus:ring-agri-600"
                  />
                  <span>I accept the AGROVERSE Terms and Conditions.</span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptPrivacy}
                    onChange={(e) => setAcceptPrivacy(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-agri-600 focus:ring-agri-600"
                  />
                  <span>I accept the AGROVERSE Privacy Policy.</span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`auth-submit auth-submit--${meta.slug} ${meta.accentClass}`}
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : mode === 'forgot'
                      ? 'Send Reset Instructions'
                      : mode === 'reset'
                        ? 'Reset Password'
                        : 'Verify Email'}
            </button>
          </form>

          <div className="auth-card__footer">
            {mode === 'login' && (
              <p>
                New to AGROVERSE?{' '}
                <Link to={`/${meta.slug}/register`} className="font-semibold text-agri-700 hover:underline">
                  Create a {meta.title.replace(' Portal', '')} account
                </Link>
              </p>
            )}
            {mode === 'register' && (
              <p>
                Already have an account?{' '}
                <Link to={`/${meta.slug}/login`} className="font-semibold text-agri-700 hover:underline">
                  Sign in here
                </Link>
              </p>
            )}
            {(mode === 'forgot' || mode === 'reset' || mode === 'verify') && (
              <p>
                <Link to={`/${meta.slug}/login`} className="font-semibold text-agri-700 hover:underline">
                  Return to Sign In
                </Link>
              </p>
            )}
          </div>
          </section>
        </div>
      </main>
    </div>
  );
}

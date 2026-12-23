import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { type Lang } from '../i18n/index.ts';
import { BrandIcon, BrandLogo } from '../components/BrandLogo.tsx';

export const LoginPage: React.FC = () => {
  const { setSession, lang, setLanguage, t } = useApp();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [storeTitle, setStoreTitle] = useState('PIPO mobilePOS');
  const [storeLogo, setStoreLogo] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [storeNameInput, setStoreNameInput] = useState('PIPO mobilePOS');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => {
        setNeedsSetup(Boolean(data.needsSetup));
        setStoreTitle(data.storeName || 'PIPO mobilePOS');
        setStoreNameInput(data.storeName || 'PIPO mobilePOS');
        setStoreLogo(data.storeLogo || '');
      })
      .catch(() => {
        setNeedsSetup(false);
        setError('Unable to reach local database server.');
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (needsSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = needsSetup
        ? { username, full_name: fullName || username, password, store_name: storeNameInput, language: lang }
        : { username, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || t('invalidLogin'));
        return;
      }
      setSession(data.token, data.user, data.settings);
    } catch {
      setError('Network error connecting to local server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-950 px-6 pt-4 pb-6 text-white flex flex-col items-center text-center">
          <div className="w-full flex justify-end mb-3">
            <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg text-xs">
              {(['en', 'fr', 'ar'] as Lang[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLanguage(l)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors ${
                    lang === l ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {storeLogo ? (
            <>
              <BrandIcon className="w-16 h-16 mb-3 border border-slate-700 shadow-lg" customSrc={storeLogo} alt={storeTitle} />
              <h1 className="text-xl font-bold tracking-tight">{storeTitle}</h1>
            </>
          ) : (
            <div className="mb-2">
              <BrandLogo variant="dark" size="lg" storeName={storeTitle} />
            </div>
          )}
          <p className="text-xs text-slate-400 mt-1">
            {needsSetup ? t('setupSubtitle') : t('loginSubtitle')}
            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-400 font-medium">V1.2</span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            {needsSetup ? (
              <ShieldCheck className="w-4 h-4 text-blue-700" />
            ) : (
              <Lock className="w-4 h-4 text-blue-700" />
            )}
            <span>{needsSetup ? t('setupTitle') : t('loginTitle')}</span>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          {needsSetup && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t('storeNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={storeNameInput}
                  onChange={(e) => setStoreNameInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t('fullName')}
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('username')}</label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              placeholder={needsSetup ? 'admin' : ''}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('password')}</label>
            <input
              type="password"
              required
              minLength={needsSetup ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {needsSetup && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t('confirmPassword')}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || needsSetup === null}
            className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-400 text-white font-semibold rounded-lg text-sm transition-colors"
          >
            {submitting ? t('loading') : needsSetup ? t('createAdmin') : t('signIn')}
          </button>
        </form>
      </div>
    </div>
  );
};

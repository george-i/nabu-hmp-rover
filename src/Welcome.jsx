import React, { useId, useState } from 'react';
import { missionRoles, signInToMission } from './mission-profile.js';
import { useLocale } from './Locale.jsx';

export default function Welcome({ profile, onSignIn }) {
  const { t } = useLocale();
  const roleId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      const result = await signInToMission(fields);
      if (result.profile) onSignIn(result.profile);
      else setError(result.error);
    } catch {
      setError('Could not sign in. Check your connection and that browser storage is enabled, then try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-card">
        <section className="welcome-briefing">
          <p className="eyebrow">{t('Mission briefing')}</p>
          <h1 id="welcome-title" style={{
            marginBottom: '48px'
          }}>{t('Welcome to Nabu Rover')}</h1>
          <p><strong>{t('Your mission:')}</strong> {t('Build a rover that can travel 1 km on each of the eight planets in the Solar System.')}</p>
          <hr style={{
            margin: '24px 0',
            color: '#ccc',
            opacity: .2
          }}/>
          <p>{t('The goal of Nabu Rover is to let you experience what it’s like to work with Nabu Agent on a product.')}</p>
        </section>
        <form className="welcome-form" onSubmit={submit} aria-labelledby="profile-title">
          <h2 id="profile-title">{t(profile ? 'Log in to your local profile' : 'Create a local profile')}</h2>
          <label>{t('Name')} <input name="name" autoComplete="name" defaultValue={profile?.name} required /></label>
          <label>{t('Age')} <input name="age" type="number" min="1" step="1" defaultValue={profile?.age} required /></label>
          <div className="welcome-field">
            <label htmlFor={roleId}>{t('Role')}</label>
            <select id={roleId} name="role" defaultValue={profile?.role ?? ''} required>
              <option value="" disabled>{t('Select a role')}</option>
              {missionRoles.map(role => <option key={role} value={role}>{t(role)}</option>)}
            </select>
          </div>
          <label>{t('Password')} <input name="password" type="password" autoComplete="current-password"
            aria-describedby="profile-note" required /></label>
          <p id="profile-note">{t('Enter the app access password provided by the app owner. Your profile is saved in this browser. When you use chat, your name and role are sent to Copilot, along with your age if you select Student.')}</p>
          {error && <p className="profile-error" role="alert">{t(error)}</p>}
          <button type="submit" disabled={pending}>{t(pending ? 'Signing in…' : profile ? 'Log in' : 'Start mission')}</button>
        </form>
      </div>
    </main>
  );
}


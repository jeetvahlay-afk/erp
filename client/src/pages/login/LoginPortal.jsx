import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LoginThemeWheel from '../../components/LoginThemeWheel';
import JellyfishLogin from './JellyfishLogin';
import CharactersLogin from './CharactersLogin';
import AuroraGlassLogin from './AuroraGlassLogin';
import CyberGridLogin from './CyberGridLogin';
import SunsetMinimalLogin from './SunsetMinimalLogin';

export const LOGIN_TEMPLATES = [
  { id: 'sunset', label: 'Vahlay Mascot', color: '#ea580c', Component: SunsetMinimalLogin },
  { id: 'jellyfish', label: 'Ocean Jellyfish', color: '#9d174d', Component: JellyfishLogin },
  { id: 'characters', label: 'Playful Mascots', color: '#2563eb', Component: CharactersLogin },
  { id: 'aurora', label: 'Aurora Glass', color: '#10b981', Component: AuroraGlassLogin },
  { id: 'cyber', label: 'Cyber Grid', color: '#6366f1', Component: CyberGridLogin },
];

const LoginPortal = () => {
  const { user } = useAuth();
  const [activeId, setActiveId] = useState('sunset');

  if (user) return <Navigate to="/" replace />;

  const active = LOGIN_TEMPLATES.find((t) => t.id === activeId) || LOGIN_TEMPLATES[0];
  const ActiveComponent = active.Component;

  return (
    <>
      <LoginThemeWheel
        templates={LOGIN_TEMPLATES}
        activeId={active.id}
        onSelect={setActiveId}
      />
      <ActiveComponent />
    </>
  );
};

export default LoginPortal;

import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LoginThemeWheel from '../../components/LoginThemeWheel';
import JellyfishLogin from './JellyfishLogin';
import CharactersLogin from './CharactersLogin';
import SunsetMinimalLogin from './SunsetMinimalLogin';
import SkyYetiLogin from './SkyYetiLogin';
import KreativeClayLogin from './KreativeClayLogin';
import VahlayLettersLogin from './VahlayLettersLogin';

export const LOGIN_TEMPLATES = [
  { id: 'sunset', label: 'Vahlay Mascot', color: '#ea580c', Component: SunsetMinimalLogin },
  { id: 'jellyfish', label: 'Ocean Jellyfish', color: '#9d174d', Component: JellyfishLogin },
  { id: 'characters', label: 'Playful Mascots', color: '#2563eb', Component: CharactersLogin },
  { id: 'sky', label: 'Sky Glass 3D', color: '#38bdf8', Component: SkyYetiLogin },
  { id: 'kreative', label: 'Kreative 3D', color: '#8b5cf6', Component: KreativeClayLogin },
  { id: 'vahlay', label: 'Vahlay Letters', color: '#dc2626', Component: VahlayLettersLogin },
];

const LoginPortal = () => {
  const { user } = useAuth();
  const [activeId, setActiveId] = useState('characters');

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

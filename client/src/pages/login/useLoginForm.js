import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const DODGE_POSITIONS = [
  { x: 86, y: -14 },
  { x: -86, y: 12 },
  { x: 74, y: 20 },
  { x: -74, y: -18 },
  { x: 96, y: 0 },
  { x: -96, y: 0 },
];

export const useLoginForm = () => {
  const [identifier, setIdentifierState] = useState('');
  const [password, setPasswordState] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [errorTrigger, setErrorTrigger] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [dodgeIdx, setDodgeIdx] = useState(-1);
  const { login, user } = useAuth();
  const navigate = useNavigate();

  const shouldDodge = !identifier.trim() || !password || Boolean(error);

  const dodge = useCallback(() => {
    setDodgeIdx((prev) => (prev + 1) % DODGE_POSITIONS.length);
  }, []);

  const resetDodge = useCallback(() => {
    setDodgeIdx(-1);
  }, []);

  const setIdentifier = useCallback((val) => {
    setIdentifierState(val);
    setError('');
    setDodgeIdx(-1);
  }, []);

  const setPassword = useCallback((val) => {
    setPasswordState(val);
    setError('');
    setDodgeIdx(-1);
  }, []);

  const triggerError = (msg) => {
    setError(msg);
    setErrorTrigger((n) => n + 1);
    dodge();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!identifier.trim()) {
      triggerError('Please enter your email or username');
      return;
    }
    if (!password) {
      triggerError('Please enter your password');
      return;
    }

    setIsLoading(true);
    setError('');
    const result = await login(identifier.trim(), password, remember);
    if (result.success) {
      resetDodge();
      navigate('/', { replace: true });
    } else {
      triggerError(result.error || 'Failed to sign in');
    }
    setIsLoading(false);
  };

  const activeOffset = shouldDodge && dodgeIdx >= 0 ? DODGE_POSITIONS[dodgeIdx] : { x: 0, y: 0 };

  const runawayProps = {
    onMouseEnter: () => {
      if (shouldDodge && !isLoading) dodge();
    },
    onPointerDown: (e) => {
      if (shouldDodge && !isLoading) {
        e.preventDefault();
        dodge();
      }
    },
    style: {
      transform: `translate(${activeOffset.x}px, ${activeOffset.y}px)`,
      transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
    },
  };

  return {
    user,
    identifier,
    setIdentifier,
    password,
    setPassword,
    remember,
    setRemember,
    showPassword,
    setShowPassword,
    error,
    errorTrigger,
    isLoading,
    handleSubmit,
    runawayProps,
  };
};

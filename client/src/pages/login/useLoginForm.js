import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export const useLoginForm = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [errorTrigger, setErrorTrigger] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const { login, user } = useAuth();
  const navigate = useNavigate();

  const triggerError = (msg) => {
    setError(msg);
    setErrorTrigger((n) => n + 1);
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
      navigate('/', { replace: true });
    } else {
      triggerError(result.error || 'Failed to sign in');
    }
    setIsLoading(false);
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
  };
};

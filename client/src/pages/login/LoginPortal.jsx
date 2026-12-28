import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import CharactersLogin from './CharactersLogin';

const LoginPortal = () => {
  const { user } = useAuth();

  if (user) return <Navigate to="/" replace />;

  return <CharactersLogin />;
};

export default LoginPortal;

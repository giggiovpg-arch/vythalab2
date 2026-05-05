import { createContext, useContext } from 'react';

interface User {
  user_id: string;
  email: string;
  name: string;
  picture?: string;
  is_pro?: boolean;
  pro_expiry_date?: string | null;
}

interface AuthContextType {
  user: User | null;
  setUser: (user: User | null) => void;
  loading: boolean;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  setUser: () => {},
  loading: true,
  logout: async () => {},
  refreshUser: async () => {},
});

export const useAuth = () => useContext(AuthContext);
export const useIsPro = () => {
  const { user } = useAuth();
  return !!user?.is_pro;
};

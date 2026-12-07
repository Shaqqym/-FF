import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CustomerAuthResponse, CustomerDto } from '@uff/shared';
import { api, setAuthToken, setUnauthorizedHandler } from './api';
import { loadSession, saveSession } from './storage';

interface SessionValue {
  /** Uygulama açılırken kayıtlı oturum okunuyor */
  ready: boolean;
  customer: CustomerDto | null;
  signIn: (res: CustomerAuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  setCustomer: (c: CustomerDto) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Müşteri oturumu: token cihazda saklanır, her API isteğine eklenir. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [customer, setCustomerState] = useState<CustomerDto | null>(null);

  const clear = useCallback(async () => {
    setAuthToken(null);
    setToken(null);
    setCustomerState(null);
    await saveSession(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void clear());
    void loadSession().then((s) => {
      if (s?.token) {
        setAuthToken(s.token);
        setToken(s.token);
        setCustomerState(s.customer);
        // Ad değiştiyse ya da oturum kapandıysa güncelle (401'de clear çalışır)
        api
          .me()
          .then((c) => {
            setCustomerState(c);
            void saveSession({ token: s.token, customer: c });
          })
          .catch(() => undefined);
      }
      setReady(true);
    });
    return () => setUnauthorizedHandler(null);
  }, [clear]);

  const value: SessionValue = {
    ready,
    customer,
    signIn: async (res) => {
      setAuthToken(res.token);
      setToken(res.token);
      setCustomerState(res.customer);
      await saveSession({ token: res.token, customer: res.customer });
    },
    signOut: async () => {
      await api.logout().catch(() => undefined);
      await clear();
    },
    setCustomer: (c) => {
      setCustomerState(c);
      if (token) void saveSession({ token, customer: c });
    },
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const v = useContext(SessionContext);
  if (!v) throw new Error('SessionProvider eksik');
  return v;
}

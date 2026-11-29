"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type SupabaseAuthContextValue = {
  client: SupabaseClient | null;
  user: User | null;
  session: Session | null;
  loading: boolean;
};

const SupabaseAuthContext = createContext<SupabaseAuthContextValue>({
  client: null,
  user: null,
  session: null,
  loading: true,
});

export function useSupabaseAuth() {
  return useContext(SupabaseAuthContext);
}

export default function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const client = useMemo(() => createSupabaseBrowserClient(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!client) {
      setLoading(false);
      return;
    }

    let active = true;
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setLoading(false);
    });

    void client.auth.getSession().then(({ data: result }) => {
      if (!active) return;
      setSession(result.session);
      setLoading(false);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const value = useMemo(
    () => ({ client, user: session?.user ?? null, session, loading }),
    [client, session, loading]
  );

  return (
    <SupabaseAuthContext.Provider value={value}>
      {children}
    </SupabaseAuthContext.Provider>
  );
}

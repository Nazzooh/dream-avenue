// src/auth/useAuth.tsx
import { useCallback, useMemo } from "react";
import { supabase } from "@/utils/supabase/client";
import { refreshAdminSession, useAdminGuard } from "../hooks/useAdminGuard";

export function useAuth() {
  const guard = useAdminGuard();

  const user = guard.user;
  const profile = guard.profile;
  const isAdmin = guard.isAdmin;
  const isLoading = guard.loading;

  const session = useMemo(() => {
    return user ? { user } : null;
  }, [user]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    const access = await refreshAdminSession(data.session);
    if (!data.user?.email_confirmed_at || !access.verified || !access.isAdmin || access.user?.id !== data.user.id) {
      await supabase.auth.signOut({ scope: 'local' });
      if (!data.user?.email_confirmed_at) throw new Error('Email not confirmed');
      if (access.profileError) throw new Error('Staff access could not be verified. Please try again.');
      throw new Error('This account does not have staff access. Contact your administrator.');
    }
    return data;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const loadProfile = useCallback(async () => {
    const state = await refreshAdminSession();
    return state.profile;
  }, []);

  return { 
    session, 
    user,
    profile, 
    loadProfile, 
    isAdmin, 
    isLoading,
    signIn,
    signOut,
  };
}

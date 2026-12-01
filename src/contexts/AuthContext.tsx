import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AuthContext, type AppRole, type Profile, type UserPermission } from "@/hooks/useAuth";
import { usernameToEmail } from "@/lib/auth-utils";
import { pickRole } from "@/lib/roles";
import type { User, Session } from "@supabase/supabase-js";

const SELECTED_YARD_KEY = "cy.selectedYardId";

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [permissions, setPermissions] = useState<UserPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedYardId, setSelectedYardIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(SELECTED_YARD_KEY);
  });
  const setSelectedYardId = (id: string | null) => {
    setSelectedYardIdState(id);
    if (typeof window !== "undefined") {
      if (id) window.localStorage.setItem(SELECTED_YARD_KEY, id);
      else window.localStorage.removeItem(SELECTED_YARD_KEY);
    }
  };
  const activeUserIdRef = useRef<string | null>(null);

  const fetchProfile = async (userId: string) => {
    activeUserIdRef.current = userId;
    try {
      // Every page waits on this, so it is one round trip: the profile (with its
      // yard's name embedded) and the roles are fetched side by side.
      const [{ data: row, error }, { data: allRoles }, { data: grants }] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, user_id, full_name, username, yard_id, shipping_line, manufacturer_id, created_at, updated_at, yards(name)')
          .eq('user_id', userId)
          .single(),
        supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', userId),
        // Extra admin tasks granted to this one account. An error here only
        // hides those buttons; it never blocks sign-in.
        supabase
          .from('user_permissions')
          .select('permission')
          .eq('user_id', userId),
      ]);
      if (error) throw error;
      const { yards, ...data } = row;

      const roles = (allRoles || []).map((r) => r.role as AppRole);
      const role = pickRole(roles);

      const yard_name = yards?.name ?? null;

      // Discard if the user has signed out (or switched) while we were fetching.
      if (activeUserIdRef.current !== userId) return;
      setProfile({ ...data, role, yard_name } as Profile);
      setPermissions((grants || []).map((g) => g.permission as UserPermission));
    } catch (e) {
      console.error('Error fetching profile:', e);
      if (activeUserIdRef.current === userId) {
        setProfile(null);
        setPermissions([]);
      }
    } finally {
      if (activeUserIdRef.current === userId) setLoading(false);
    }
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        setTimeout(() => fetchProfile(session.user.id), 0);
      } else {
        activeUserIdRef.current = null;
        setProfile(null);
        setPermissions([]);
        setLoading(false);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      } else {
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signIn = async (username: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const isSuperAdmin = () => profile?.role === 'super_admin';
  const isAdmin = () => profile?.role === 'admin' || profile?.role === 'super_admin';
  const isInspector = () => profile?.role === 'inspector';
  const isLineRep = () => profile?.role === 'line_rep';
  const isReadOnlyAdmin = () => profile?.role === 'read_only_admin';
  const isManufacturerRep = () => profile?.role === 'manufacturer_rep';
  const hasPermission = (permission: UserPermission) => permissions.includes(permission);
  const currentYardId = () => {
    if (profile?.role === 'super_admin') return selectedYardId; // null = all yards
    return profile?.yard_id ?? null;
  };

  return (
    <AuthContext.Provider
      value={{
        user, session, profile, loading,
        signIn, signOut,
        isAdmin, isSuperAdmin, isInspector, isLineRep, isReadOnlyAdmin, isManufacturerRep,
        hasPermission,
        currentYardId,
        selectedYardId, setSelectedYardId,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

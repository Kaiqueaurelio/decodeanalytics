import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { hasAdministratorAccess } from "@/lib/access";

export type AppRole =
  | "administrador"
  | "admin"
  | "super_admin"
  | "atendente"
  | "producao"
  | "financeiro"
  | "vendedor"
  | "aguardando_aprovacao"
  | "viewer";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  signOut: () => Promise<void>;
  hasRole: (...r: AppRole[]) => boolean;
  isAdmin: boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let roleRequest = 0;
    let deferredLoad: ReturnType<typeof setTimeout> | undefined;
    let currentUserId: string | null = null;

    async function loadRoles(userId: string) {
      const requestId = ++roleRequest;
      currentUserId = userId;
      setLoading(true);
      try {
        let { data: roleRows, error: roleError } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId);
        if (roleError) {
          await new Promise((r) => setTimeout(r, 800));
          ({ data: roleRows, error: roleError } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", userId));
        }
        if (!active || requestId !== roleRequest) return;
        if (roleError) {
          console.error("[Auth] Não foi possível carregar user_roles.", roleError);
          setRoles([]);
          return;
        }
        const validRoles = (roleRows ?? [])
          .map((row: { role?: string }) => row.role)
          .filter((role: string | undefined): role is AppRole =>
            Boolean(
              role &&
              [
                "administrador",
                "admin",
                "super_admin",
                "atendente",
                "producao",
                "financeiro",
                "vendedor",
                "aguardando_aprovacao",
                "viewer",
              ].includes(role),
            ),
          );
        setRoles(validRoles);
      } catch (error) {
        if (!active || requestId !== roleRequest) return;
        console.error("[Auth] Falha inesperada ao carregar os papéis do usuário.", error);
        setRoles([]);
      } finally {
        if (active && requestId === roleRequest) setLoading(false);
      }
    }

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      // Keep roles on token refresh / tab focus for the same user.
      if (nextSession?.user && nextSession.user.id === currentUserId) return;
      setRoles([]);
      if (deferredLoad) clearTimeout(deferredLoad);
      if (nextSession?.user) {
        deferredLoad = setTimeout(() => {
          void loadRoles(nextSession.user.id);
        }, 0);
      } else {
        roleRequest += 1;
        currentUserId = null;
        setLoading(false);
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error("[Auth] Não foi possível recuperar a sessão.", error);
          setSession(null);
          setRoles([]);
          setLoading(false);
          return;
        }
        setSession(data.session);
        if (data.session?.user && data.session.user.id !== currentUserId) {
          void loadRoles(data.session.user.id);
        } else if (!data.session?.user) {
          setRoles([]);
          setLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error("[Auth] Falha inesperada ao recuperar a sessão.", error);
        setSession(null);
        setRoles([]);
        setLoading(false);
      });

    return () => {
      active = false;
      roleRequest += 1;
      if (deferredLoad) clearTimeout(deferredLoad);
      sub.subscription.unsubscribe();
    };
  }, []);

  const value: AuthCtx = {
    user: session?.user ?? null,
    session,
    roles,
    loading,
    signOut: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },
    hasRole: (...r) => r.some((x) => roles.includes(x)),
    isAdmin: hasAdministratorAccess(roles),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export const ROLE_LABEL: Record<AppRole, string> = {
  administrador: "Administrador",
  admin: "Administrador",
  super_admin: "Administrador",
  atendente: "Atendente",
  producao: "Produção",
  financeiro: "Financeiro",
  vendedor: "Vendedor",
  aguardando_aprovacao: "Aguardando aprovação",
  viewer: "Somente leitura",
};

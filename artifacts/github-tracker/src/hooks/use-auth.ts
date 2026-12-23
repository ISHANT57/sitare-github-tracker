import { useQuery } from "@tanstack/react-query";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface AuthState {
  authenticated: boolean;
  login?: string;
  name?: string | null;
  avatarUrl?: string;
  isAdmin?: boolean;
}

/**
 * Current signed-in user (if any) and whether they're allowed to perform
 * admin actions. The backend is the real enforcement point (every
 * write/admin route checks this independently) — this hook only drives UI
 * (show/hide/disable buttons), it is not itself a security boundary.
 */
export function useAuth() {
  const { data, isLoading } = useQuery<AuthState>({
    queryKey: ["auth-me"],
    queryFn: () => fetch(`${BASE}/api/auth/me`, { credentials: "include" }).then((r) => r.json()),
    staleTime: 60_000,
  });

  return {
    isLoading,
    authenticated: data?.authenticated ?? false,
    isAdmin: data?.isAdmin ?? false,
    login: data?.login,
    name: data?.name,
    avatarUrl: data?.avatarUrl,
  };
}

export function signInUrl(): string {
  // Come back to the page the user was on after GitHub sign-in.
  const here = window.location.pathname.slice(BASE.length) || "/dashboard";
  return `${BASE}/api/auth/github/login?returnTo=${encodeURIComponent(here === "/" ? "/dashboard" : here)}`;
}

export async function signOut(): Promise<void> {
  await fetch(`${BASE}/api/auth/logout`, { method: "POST", credentials: "include" });
}

/** The user + tenant + membership context returned by `/auth/*` endpoints. */
export interface AuthSessionUser {
  userId: string;
  email: string;
  phone: string | null;
  fullName: string;
  tenantId: string;
  tenantSlug: string;
  membershipId: string;
  roleName: string;
  permissions: Record<string, unknown>;
  activeModules: string[];
  shadowModules: string[];
}

export interface SessionResult {
  user: AuthSessionUser;
  accessToken: string;
}

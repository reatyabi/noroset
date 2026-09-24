/** Email configured via BOOTSTRAP_ADMIN_EMAIL receives the `super_admin` platform role on registration. */
export function isBootstrapAdminEmail(email: string): boolean {
  const bootstrap = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(bootstrap && bootstrap === email.trim().toLowerCase());
}

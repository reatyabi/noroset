-- Custom SQL migration file, put your code below! --

-- gen_random_uuid() is built into PostgreSQL 16 core, but pgcrypto is
-- enabled defensively per the implementation spec ("enable pgcrypto if required").
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Generic "bump updated_at on row change" trigger, shared by every table
-- below that carries an `updated_at` column (rule 4.3 of the spec).
CREATE OR REPLACE FUNCTION ns_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER ns_users_set_updated_at
  BEFORE UPDATE ON "ns_users"
  FOR EACH ROW
  EXECUTE FUNCTION ns_set_updated_at();

CREATE TRIGGER ns_businesses_set_updated_at
  BEFORE UPDATE ON "ns_businesses"
  FOR EACH ROW
  EXECUTE FUNCTION ns_set_updated_at();

CREATE TRIGGER ns_workspaces_set_updated_at
  BEFORE UPDATE ON "ns_workspaces"
  FOR EACH ROW
  EXECUTE FUNCTION ns_set_updated_at();

CREATE TRIGGER ns_business_subscriptions_set_updated_at
  BEFORE UPDATE ON "ns_business_subscriptions"
  FOR EACH ROW
  EXECUTE FUNCTION ns_set_updated_at();

-- FORCE so RLS is also applied to the table owner (the single application
-- role connects as the owner in this dev-only single-role setup); otherwise
-- Postgres would let the owner bypass every policy above by default.
ALTER TABLE "ns_workspaces" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ns_business_members" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ns_workspace_members" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ns_business_subscriptions" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ns_invoices" FORCE ROW LEVEL SECURITY;


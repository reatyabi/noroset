import { AppSidebar } from "@/components/core/app-sidebar";
import { AccountRootDashboard } from "@/components/module/ac/account-root-dashboard";

export default function AccountPage() {
  return (
    <div className="min-h-screen bg-[var(--paper)] font-sans text-foreground">
      <AppSidebar />
      <AccountRootDashboard />
    </div>
  );
}

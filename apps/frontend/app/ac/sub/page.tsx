import { AppSidebar } from "@/components/core/app-sidebar";

export default function AccountSubscriptionPage() {
  return (
    <div className="min-h-screen bg-[var(--paper)] font-sans text-foreground">
      <AppSidebar />
      <section className="min-h-screen px-4 pb-10 pt-20 sm:px-6 lg:py-8 lg:pe-8 lg:ps-28">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 text-right">
          <span className="text-sm font-bold text-[var(--tenant-accent)]">حساب کاربری</span>
          <h1 className="text-2xl font-black leading-10 text-foreground sm:text-3xl">اشتراک ها و پرداخت ها</h1>
        </div>
      </section>
    </div>
  );
}

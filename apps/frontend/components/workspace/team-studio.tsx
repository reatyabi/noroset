"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, Check, Mail, RotateCcw, UserPlus, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/auth-client";
import {
  assignPosition,
  createPosition,
  inviteToPosition,
  listPositions,
  memberRoleLabels,
  positionStatusLabels,
  revokePosition,
  type MemberRole,
  type PositionInviteStatus,
  type PositionView,
} from "@/lib/norocore-api";

/** Badge styling per position lifecycle state (workspace light + dark parity). */
const STATUS_BADGE_CLASS: Record<PositionInviteStatus, string> = {
  OPEN: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  INVITED: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  FILLED: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};

const GHOST_PLACEHOLDER = /^ghost\+[0-9a-f-]+@ghost\.noroset\.internal$/i;

/** `true` when an email is the unroutable placeholder backing a ghost seat. */
function isPlaceholderEmail(email: string | null): boolean {
  return Boolean(email && GHOST_PLACEHOLDER.test(email));
}

type StudioState = {
  loading: boolean;
  error: string | null;
  traceId: string | null;
  positions: PositionView[];
};

/**
 * Team Studio — organizational positions (`پست سازمانی`) + the unified roster of
 * filled members and empty/ghost seats.
 *
 * Ghost seats are real `tenant_memberships` rows, so NoroFlow stages can be
 * assigned to a position before a human accepts it. The component owns the
 * refetch loop; `onMutated` lets the host view (NoroCore) refresh its own
 * member/credit data in the same tick.
 */
export function TeamStudio({
  canManage,
  onMutated,
}: {
  canManage: boolean;
  onMutated?: () => void;
}) {
  const [state, setState] = useState<StudioState>({
    loading: true,
    error: null,
    traceId: null,
    positions: [],
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null, traceId: null }));
    try {
      const positions = await listPositions();
      setState({ loading: false, error: null, traceId: null, positions });
    } catch (e) {
      setState((s) => ({
        ...s,
        loading: false,
        error: e instanceof ApiError ? e.message : "خطا در دریافت پست‌های سازمانی.",
        traceId: crypto.randomUUID(),
      }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const ghosts = state.positions.filter((p) => p.isGhost);
  const filled = state.positions.filter((p) => !p.isGhost);

  async function handleInvite(position: PositionView, email: string, fullName: string) {
    setBusyId(position.id);
    setNotice(null);
    try {
      await inviteToPosition(position.id, {
        email,
        ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
      });
      await load();
      onMutated?.();
      setNotice(`دعوت‌نامه برای پست «${position.title}» ثبت شد.`);
    } catch (e) {
      setState((s) => ({ ...s, error: e instanceof ApiError ? e.message : "خطا در ثبت دعوت‌نامه." }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleAssign(position: PositionView, email: string, fullName: string) {
    setBusyId(position.id);
    setNotice(null);
    try {
      await assignPosition(position.id, {
        email,
        ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
      });
      await load();
      onMutated?.();
      setNotice(`پست «${position.title}» به عضو فعال متصل شد.`);
    } catch (e) {
      setState((s) => ({ ...s, error: e instanceof ApiError ? e.message : "خطا در تخصیص عضو." }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevoke(position: PositionView) {
    setBusyId(position.id);
    setNotice(null);
    try {
      await revokePosition(position.id);
      await load();
      onMutated?.();
      setNotice(`پست «${position.title}» غیرفعال شد (سابقه کارتابل حفظ می‌شود).`);
    } catch (e) {
      setState((s) => ({ ...s, error: e instanceof ApiError ? e.message : "خطا در غیرفعال‌سازی پست." }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base font-black">
          <span className="flex items-center gap-2">
            <Briefcase className="size-4" aria-hidden="true" />
            پست‌های سازمانی و استودیوی تیم
          </span>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {state.positions.length} پست · {ghosts.length} بدون متصدی
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {state.error && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            <p className="text-sm leading-7">{state.error}</p>
            {state.traceId && (
              <p className="mt-1 text-[10px] text-rose-900/70 dark:text-rose-200/70">
                شناسه خطا:{" "}
                <bdi dir="ltr" className="font-mono tabular-nums">
                  {state.traceId}
                </bdi>
              </p>
            )}
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              تلاش دوباره
            </Button>
          </div>
        )}

        {notice && (
          <div
            className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
            aria-live="polite"
          >
            <p className="text-sm leading-7">{notice}</p>
          </div>
        )}

        {/* Loading state — geometry-matching skeleton (CLS = 0). */}
        {state.loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ) : state.positions.length === 0 ? (
          /* Empty state — Dual CTA (DS §7). */
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-zinc-300 p-6 text-center dark:border-zinc-700">
            <Users className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm leading-7 text-muted-foreground">
              هنوز هیچ پست سازمانی تعریف نشده است. یک پست بسازید تا بتوانید وظایف نوروفلو را پیش از استخدام نیرو به آن ارجاع دهید.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <CreatePositionDialog
                canManage={canManage}
                onCreated={() => {
                  void load();
                  onMutated?.();
                }}
              />
              <span className="ai-pill-badge inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold">
                ✦ استخدام ایجنت از مارکت‌پلیس
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <PositionGroup
              title="پست‌های بدون متصدی (قابل ارجاع در نوروفلو)"
              emptyText="همه پست‌ها متصدی دارند."
              positions={ghosts}
              canManage={canManage}
              busyId={busyId}
              onInvite={handleInvite}
              onAssign={handleAssign}
              onRevoke={handleRevoke}
            />
            <PositionGroup
              title="پست‌های دارای متصدی"
              emptyText="هنوز پستی به عضو فعال متصل نشده است."
              positions={filled}
              canManage={canManage}
              busyId={busyId}
              onInvite={handleInvite}
              onAssign={handleAssign}
              onRevoke={handleRevoke}
            />

            <div className="flex flex-wrap items-center gap-2">
              <CreatePositionDialog
                canManage={canManage}
                onCreated={() => {
                  void load();
                  onMutated?.();
                }}
              />
              {!canManage && (
                <span className="text-xs text-muted-foreground">
                  فقط مالک یا مدیر می‌تواند پست سازمانی تعریف کند.
                </span>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** A titled roster group (`win11-nested` sub-grouping inside the studio card). */
function PositionGroup({
  title,
  emptyText,
  positions,
  canManage,
  busyId,
  onInvite,
  onAssign,
  onRevoke,
}: {
  title: string;
  emptyText: string;
  positions: PositionView[];
  canManage: boolean;
  busyId: string | null;
  onInvite: (position: PositionView, email: string, fullName: string) => Promise<void>;
  onAssign: (position: PositionView, email: string, fullName: string) => Promise<void>;
  onRevoke: (position: PositionView) => Promise<void>;
}) {
  return (
    <div className="win11-nested flex flex-col gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <p className="flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
        <Users className="size-4" aria-hidden="true" />
        {title}
      </p>
      {positions.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {positions.map((p) => (
            <PositionRow
              key={p.id}
              position={p}
              canManage={canManage}
              busy={busyId === p.id}
              onInvite={onInvite}
              onAssign={onAssign}
              onRevoke={onRevoke}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** One position row — status badge, holder identity, and per-row actions. */
function PositionRow({
  position,
  canManage,
  busy,
  onInvite,
  onAssign,
  onRevoke,
}: {
  position: PositionView;
  canManage: boolean;
  busy: boolean;
  onInvite: (position: PositionView, email: string, fullName: string) => Promise<void>;
  onAssign: (position: PositionView, email: string, fullName: string) => Promise<void>;
  onRevoke: (position: PositionView) => Promise<void>;
}) {
  const revoked = position.membershipStatus === "REVOKED";
  const showPlaceholderEmail = position.holderEmail && !isPlaceholderEmail(position.holderEmail);

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-white p-2 dark:border-zinc-800/80 dark:bg-zinc-900">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {position.title}
          </span>
          <Badge className={`px-1.5 py-0.5 text-[11px] ${STATUS_BADGE_CLASS[position.inviteStatus]}`}>
            {positionStatusLabels[position.inviteStatus]}
          </Badge>
          {revoked && (
            <Badge variant="destructive" className="px-1.5 py-0.5 text-[11px]">
              غیرفعال
            </Badge>
          )}
        </span>

        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
          <span>{memberRoleLabels[position.roleName as MemberRole] ?? position.roleName}</span>
          {showPlaceholderEmail && (
            <span className="inline-flex items-center gap-1">
              <Mail className="size-3" aria-hidden="true" />
              <bdi dir="ltr" className="font-mono">
                {position.holderEmail}
              </bdi>
            </span>
          )}
          {position.inviteEmail && !showPlaceholderEmail && (
            <span className="inline-flex items-center gap-1">
              <Mail className="size-3" aria-hidden="true" />
              <bdi dir="ltr" className="font-mono">
                {position.inviteEmail}
              </bdi>
            </span>
          )}
          <span>
            شناسه پست:{" "}
            <bdi dir="ltr" className="font-mono tabular-nums">
              {position.id.slice(0, 8)}
            </bdi>
          </span>
        </span>
      </span>

      {canManage && (
        <span className="flex shrink-0 flex-wrap items-center gap-1.5">
          <InviteMemberDialog position={position} busy={busy} onSubmit={onInvite} />
          {position.isGhost && <FillPositionDialog position={position} busy={busy} onSubmit={onAssign} />}
          {!revoked && (
            <Button
              variant="ghost"
              size="sm"
              loading={busy}
              className="text-rose-700 dark:text-rose-300"
              onClick={() => void onRevoke(position)}
            >
              غیرفعال‌سازی
            </Button>
          )}
        </span>
      )}
    </li>
  );
}

type DialogState = { title: string; email: string; fullName: string; roleName: MemberRole; limit: string; error: string | null; pending: boolean };

const INITIAL: DialogState = {
  title: "",
  email: "",
  fullName: "",
  roleName: "MEMBER",
  limit: "200",
  error: null,
  pending: false,
};

/**
 * `+ تعریف پست سازمانی` — defines an empty (ghost) position that NoroFlow stages
 * can be assigned to immediately, optionally with an email invite attached.
 */
export function CreatePositionDialog({ canManage, onCreated }: { canManage: boolean; onCreated?: () => void }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<DialogState>(INITIAL);

  async function submit() {
    const title = state.title.trim();
    if (!title) {
      setState((s) => ({ ...s, error: "عنوان پست سازمانی را وارد کنید." }));
      return;
    }
    setState((s) => ({ ...s, pending: true, error: null }));
    try {
      await createPosition({
        title,
        roleName: state.roleName,
        ...(state.email.trim() ? { inviteEmail: state.email.trim().toLowerCase() } : {}),
        monthlyCreditLimit: Number(state.limit) || 0,
      });
      setState(INITIAL);
      setOpen(false);
      onCreated?.();
    } catch (e) {
      setState((s) => ({
        ...s,
        pending: false,
        error: e instanceof ApiError ? e.message : "خطا در تعریف پست سازمانی.",
      }));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setState(INITIAL); }}>
      <DialogTrigger
        disabled={!canManage}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0b57d0] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0842a0] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400"
      >
        <Briefcase className="size-3.5" aria-hidden="true" />
        تعریف پست سازمانی
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>تعریف پست سازمانی جدید</DialogTitle>
          <DialogDescription className="leading-7">
            یک پست خالی بسازید تا بتوانید وظایف نوروفلو را پیش از استخدام نیرو به آن ارجاع دهید. پس از دعوت و پذیرش عضو، همان پست پر می‌شود و سابقه کارتابل حفظ می‌گردد.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">عنوان پست</span>
            <Input
              value={state.title}
              onChange={(e) => setState((s) => ({ ...s, title: e.target.value }))}
              placeholder="مثال: مدیر مالی"
              autoFocus
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">سطح نقش</span>
            <select
              value={state.roleName}
              onChange={(e) => setState((s) => ({ ...s, roleName: e.target.value as MemberRole }))}
              className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
            >
              <option value="MEMBER">{memberRoleLabels.MEMBER}</option>
              <option value="ADMIN">{memberRoleLabels.ADMIN}</option>
              <option value="OWNER">{memberRoleLabels.OWNER}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">ایمیل دعوت (اختیاری)</span>
            <Input
              dir="ltr"
              className="font-mono"
              inputMode="email"
              value={state.email}
              onChange={(e) => setState((s) => ({ ...s, email: e.target.value }))}
              placeholder="manager@example.com"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">سقف اعتبار ماهانه</span>
            <Input
              inputMode="numeric"
              className="tabular-nums"
              value={state.limit}
              onChange={(e) => setState((s) => ({ ...s, limit: e.target.value }))}
            />
          </label>

          {state.error && (
            <div
              className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              <p className="text-sm leading-7">{state.error}</p>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            انصراف
          </Button>
          <Button loading={state.pending} disabled={!canManage} onClick={() => void submit()}>
            <Briefcase className="size-4" />
            ثبت پست سازمانی
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * `+ دعوت عضو جدید` — attaches an email invite to an existing empty position.
 * The membership row id is preserved, so in-flight `noroflow_tasks` stay valid.
 */
export function InviteMemberDialog({
  position,
  busy,
  onSubmit,
}: {
  position: PositionView;
  busy: boolean;
  onSubmit: (position: PositionView, email: string, fullName: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const value = email.trim().toLowerCase();
    if (!value) {
      setError("ایمیل عضو را وارد کنید.");
      return;
    }
    setError(null);
    await onSubmit(position, value, fullName);
    setEmail("");
    setFullName("");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setEmail(""); setFullName(""); setError(null); } }}>
      <DialogTrigger className="inline-flex min-h-7 items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--tenant-accent)_28%,var(--border))] px-2.5 text-[0.8rem] font-medium text-[var(--tenant-accent)] transition-colors hover:bg-[var(--tenant-accent-soft)]">
        <UserPlus className="size-3.5" aria-hidden="true" />
        دعوت عضو
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>دعوت عضو به پست «{position.title}»</DialogTitle>
          <DialogDescription className="leading-7">
            با پذیرش دعوت، همین پست پر می‌شود و ارجاعات قبلی کارتابل نوروفلو دست‌نخورده باقی می‌ماند.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">ایمیل عضو</span>
            <Input
              dir="ltr"
              className="font-mono"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="member@example.com"
              autoFocus
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">نام نمایشی (اختیاری)</span>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: مریم رضایی"
            />
          </label>

          {position.inviteEmail && (
            <p className="text-xs text-muted-foreground">
              دعوت قبلی:{" "}
              <bdi dir="ltr" className="font-mono">
                {position.inviteEmail}
              </bdi>
            </p>
          )}

          {error && (
            <div
              className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              <p className="text-sm leading-7">{error}</p>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            انصراف
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            <UserPlus className="size-4" />
            ثبت دعوت‌نامه
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Fills an empty position with a real human. When the email already has an
 * identity the seat becomes `FILLED`; otherwise the invite is recorded and the
 * seat stays a ghost until acceptance.
 */
export function FillPositionDialog({
  position,
  busy,
  onSubmit,
}: {
  position: PositionView;
  busy: boolean;
  onSubmit: (position: PositionView, email: string, fullName: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const value = email.trim().toLowerCase();
    if (!value) {
      setError("ایمیل عضو را وارد کنید.");
      return;
    }
    setError(null);
    await onSubmit(position, value, fullName);
    setEmail("");
    setFullName("");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setEmail(""); setFullName(""); setError(null); } }}>
      <DialogTrigger className="inline-flex min-h-7 items-center gap-1 rounded-md bg-[#0b57d0] px-2.5 text-[0.8rem] font-semibold text-white transition-colors hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400">
        <Check className="size-3.5" aria-hidden="true" />
        تخصیص عضو
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>تخصیص عضو به پست «{position.title}»</DialogTitle>
          <DialogDescription className="leading-7">
            ایمیل عضو را وارد کنید. اگر حساب کاربری داشته باشد مستقیماً به این پست متصل می‌شود؛ در غیر این صورت حساب کاربری جدیدی ساخته و پست فوراً فعال می‌شود.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">ایمیل عضو</span>
            <Input
              dir="ltr"
              className="font-mono"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="member@example.com"
              autoFocus
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">نام نمایشی (اختیاری)</span>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: مریم رضایی"
            />
          </label>

          {error && (
            <div
              className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              <p className="text-sm leading-7">{error}</p>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            انصراف
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            <Check className="size-4" />
            تخصیص پست
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


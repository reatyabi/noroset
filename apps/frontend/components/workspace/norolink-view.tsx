"use client";

import { useCallback, useEffect, useState } from "react";
import { Link2, Plus, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { MicaWindow } from "@/components/workspace/mica-window";
import { NoroLinkStudio } from "@/components/workspace/norolink-studio";
import { ApiError, readAuthSession } from "@/lib/auth-client";
import { fetchN8lPublic } from "@/lib/n8l-api";
import {
  createEndpoint,
  listEndpoints,
  listLogs,
  updateN8lLinks,
  type N8lLinkItem,
  type NoroLinkEndpoint,
  type NoroLinkLog,
} from "@/lib/norolink-api";

const PROTOCOLS = ["REST_API", "WEBHOOK", "MCP_SERVER", "IRAN_ACCOUNTING"];

export function NoroLinkView() {
  const tenantSlug = readAuthSession()?.tenantSlug ?? "";

  const [endpoints, setEndpoints] = useState<NoroLinkEndpoint[]>([]);
  const [logs, setLogs] = useState<NoroLinkLog[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [n8lBio, setN8lBio] = useState("");
  const [n8lLinks, setN8lLinks] = useState<N8lLinkItem[]>([]);

  const [name, setName] = useState("");
  const [protocolType, setProtocolType] = useState("REST_API");
  const [baseUrl, setBaseUrl] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [eps, logPage] = await Promise.all([listEndpoints(), listLogs({ limit: 20 })]);
      setEndpoints(eps);
      setLogs(logPage.items);
      setNextCursor(logPage.nextCursor);
      if (tenantSlug) {
        const pub = await fetchN8lPublic(tenantSlug);
        if (pub) {
          setN8lBio(pub.n8l.bio ?? "");
          setN8lLinks(pub.n8l.links ?? []);
        }
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت اتصالات.");
    } finally {
      setLoading(false);
    }
  }, [tenantSlug]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function loadOlder() {
    if (!nextCursor) return;
    try {
      const page = await listLogs({ limit: 20, cursor: nextCursor });
      setLogs((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت لاگ‌ها.");
    }
  }

  async function create() {
    setCreating(true);
    setError(null);
    try {
      await createEndpoint({ name, protocolType, baseUrl });
      setName("");
      setBaseUrl("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ایجاد اتصال.");
    } finally {
      setCreating(false);
    }
  }

  async function saveN8l() {
    setError(null);
    try {
      await updateN8lLinks({ bio: n8lBio, links: n8lLinks });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره لینک‌باکس.");
    }
  }

  return (
    <MicaWindow>
      <div className="flex flex-col gap-4">
        {error && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
              تلاش دوباره
            </Button>
          </div>
        )}

        {loading ? (
          <Skeleton className="h-40 w-full rounded-lg" />
        ) : (
          <>
            <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base font-black">
                  <Link2 className="size-4" />
                  اتصالات
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {endpoints.length === 0 ? (
                  <p className="text-sm leading-7 text-muted-foreground">اتصالی ثبت نشده است.</p>
                ) : (
                  endpoints.map((ep) => (
                    <div
                      key={ep.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
                    >
                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-semibold">{ep.name}</span>
                        <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                          {ep.baseUrl}
                        </bdi>
                      </div>
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
                        <bdi dir="ltr">{ep.protocolType}</bdi>
                      </Badge>
                    </div>
                  ))
                )}

                <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/60 p-3 dark:border-zinc-800/80">
                  <div className="flex flex-wrap gap-2">
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="نام اتصال…"
                      className="min-w-40 flex-1"
                    />
                    <select
                      value={protocolType}
                      onChange={(e) => setProtocolType(e.target.value)}
                      className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
                    >
                      {PROTOCOLS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Input
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="آدرس پایه…"
                    className="font-mono"
                    dir="ltr"
                  />
                  <Button loading={creating} onClick={() => void create()}>
                    <Plus className="size-4" />
                    افزودن اتصال
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              <CardHeader>
                <CardTitle className="text-base font-black">لینک‌باکس عمومی (n8l)</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-sm leading-7 text-muted-foreground">
                  پیش‌نمایش:{" "}
                  <bdi dir="ltr" className="font-mono text-xs">
                    {tenantSlug ? `https://${tenantSlug}.n8l.ir` : "—"}
                  </bdi>
                </p>
                <Textarea
                  value={n8lBio}
                  onChange={(e) => setN8lBio(e.target.value)}
                  placeholder="توضیح کوتاه سازمان…"
                  rows={2}
                />
                {n8lLinks.map((link, i) => (
                  <div key={i} className="flex flex-wrap gap-2">
                    <Input
                      value={link.label}
                      onChange={(e) =>
                        setN8lLinks((p) => p.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))
                      }
                      placeholder="عنوان لینک…"
                      className="flex-1"
                    />
                    <Input
                      value={link.href}
                      onChange={(e) =>
                        setN8lLinks((p) => p.map((l, j) => (j === i ? { ...l, href: e.target.value } : l)))
                      }
                      placeholder="https://…"
                      className="flex-1 font-mono"
                      dir="ltr"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setN8lLinks((p) => p.filter((_, j) => j !== i))}
                    >
                      حذف
                    </Button>
                  </div>
                ))}
                <Button
                  variant="outline"
                  onClick={() =>
                    setN8lLinks((p) => [...p, { id: crypto.randomUUID(), label: "", href: "" }])
                  }
                >
                  <Plus className="size-4" />
                  افزودن لینک
                </Button>
                <Button onClick={() => void saveN8l()}>ذخیره لینک‌باکس</Button>
              </CardContent>
            </Card>

            {/* Slice 11, Pillar 4: outbound endpoints + inbound webhooks. */}
            <span className="text-base font-black">استودیوی یکپارچه‌سازی (NoroLink Studio)</span>
            <NoroLinkStudio tenantSlug={tenantSlug} />

            <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2 text-base font-black">
                  <span>لاگ‌های همگام‌سازی</span>
                  <Button variant="ghost" size="sm" onClick={() => void load()}>
                    <RefreshCw className="size-4" />
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {logs.length === 0 ? (
                  <p className="text-sm leading-7 text-muted-foreground">لاگی ثبت نشده است.</p>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
                    >
                      <span className="text-xs text-muted-foreground">
                        <bdi dir="ltr" className="font-mono">{log.createdAt}</bdi>
                      </span>
                      <Badge
                        variant="secondary"
                        className={
                          log.httpStatus && log.httpStatus >= 400
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }
                      >
                        <span className="tabular-nums">{log.httpStatus ?? "—"}</span>
                        {log.durationMs != null && (
                          <span className="tabular-nums"> · {log.durationMs}ms</span>
                        )}
                      </Badge>
                    </div>
                  ))
                )}
                {nextCursor && (
                  <Button variant="outline" onClick={() => void loadOlder()}>
                    مشاهده قدیمی‌تر
                  </Button>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </MicaWindow>
  );
}

"use client";

import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { persianNumber } from "@/lib/noroform-format";
import { DefinitionSourceBadge, InstanceStageStepper } from "@/components/noroflow/flow-shared";
import type { FlowDefinition } from "@/lib/noroflow-api";
import { FlowStudioDialog } from "./flow-studio-dialog";

/** Aggregated stage stats for a definition row. */
function stageStats(stages: FlowDefinition["stages"]) {
  return {
    aiCount: stages.filter((stage) => stage.assigneeType === "AI_AGENT").length,
    totalHours: stages.reduce((sum, stage) => sum + stage.slaHours, 0),
  };
}

/** Tab 2 — استودیوی طراحی فرآیند (Flow Studio). */
export function FlowStudioTab({
  definitions,
  loading,
  onCreated,
}: {
  definitions: FlowDefinition[];
  loading: boolean;
  onCreated: () => void;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
          استودیوی طراحی فرآیندهای متصل به نورودیتا
        </h2>
        <Button
          type="button"
          size="sm"
          className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
          onClick={() => setDialogOpen(true)}
        >
          <Plus className="size-4" aria-hidden="true" />
          طراحی فرآیند جدید
        </Button>
      </div>

      {loading ? (
        <>
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </>
      ) : definitions.length === 0 ? (
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardContent className="flex flex-col items-start gap-3 p-5">
            <p className="text-sm leading-7 text-muted-foreground">
              هنوز فرآیندی طراحی نشده است. با طراحی هوشمند، یکی از چهار الگوی آماده، یا طراحی خالی
              شروع کنید.
            </p>
            <Button
              type="button"
              size="sm"
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              onClick={() => setDialogOpen(true)}
            >
              <Plus className="size-4" aria-hidden="true" />
              طراحی فرآیند جدید
            </Button>
          </CardContent>
        </Card>
      ) : (
        definitions.map((definition) => (
          <DefinitionCard
            key={definition.id}
            definition={definition}
            expanded={expandedId === definition.id}
            onToggle={() => setExpandedId(expandedId === definition.id ? null : definition.id)}
          />
        ))
      )}

      <FlowStudioDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={() => {
          setDialogOpen(false);
          onCreated();
        }}
      />
    </div>
  );
}

/** One definition row with its entity binding and expandable stage list. */
function DefinitionCard({
  definition,
  expanded,
  onToggle,
}: {
  definition: FlowDefinition;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { aiCount, totalHours } = stageStats(definition.stages);

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-black">
            {definition.title}
            {!definition.isActive && (
              <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
                غیرفعال
              </Badge>
            )}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <DefinitionSourceBadge source={definition.source} />
            <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
              {persianNumber(definition.stages.length)} مرحله
            </Badge>
            {aiCount > 0 && (
              <Badge className="ai-pill-badge gap-1 border px-1.5 py-0.5 text-[11px]">
                <Sparkles className="size-3" aria-hidden="true" />
                {persianNumber(aiCount)} ایجنت
              </Badge>
            )}
            <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
              مجموع SLA {persianNumber(totalHours)} ساعت
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span>جدول متصل:</span>
          <span className="font-semibold text-zinc-700 dark:text-zinc-300">
            {definition.linkedTableName ?? "بدون اتصال"}
          </span>
          {definition.entityStatusField && (
            <>
              <span>| ستون وضعیت:</span>
              <bdi dir="ltr" className="font-mono">
                {definition.entityStatusField}
              </bdi>
            </>
          )}
          {definition.entryStatusValue && (
            <>
              <span>| شروع خودکار در وضعیت:</span>
              <span className="font-semibold">{definition.entryStatusValue}</span>
            </>
          )}
          <span className="tabular-nums">
            | {persianNumber(definition.activeInstances)} پرونده در جریان
          </span>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <InstanceStageStepper
          stages={definition.stages.map((stage, index) => ({
            key: stage.id,
            title: stage.title,
            order: index,
            targetStatusValue: stage.targetStatusValue,
            assigneeType: stage.assigneeType,
            slaHours: stage.slaHours,
            isCurrent: false,
            isComplete: false,
          }))}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? "بستن جزئیات مراحل" : "مشاهده جزئیات مراحل و وضعیت‌ها"}
        </Button>
        {expanded && (
          <ul className="flex flex-col gap-1.5">
            {definition.stages.map((stage, index) => (
              <li
                key={stage.id}
                className="win11-nested-card rounded-lg border border-zinc-200/60 bg-slate-50 p-3 text-xs dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">
                    {persianNumber(index + 1)}. {stage.title}
                  </span>
                  <Badge variant="secondary" className="px-1.5 py-0.5 text-[10px] tabular-nums">
                    SLA {persianNumber(stage.slaHours)} ساعت
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  وضعیت هدف روی رکورد: <strong>{stage.targetStatusValue}</strong>
                  {stage.assigneeType === "AI_AGENT" ? " — سپرده به ایجنت هوش مصنوعی" : ""}
                </p>
                {stage.instructions && (
                  <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                    {stage.instructions}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

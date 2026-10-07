"use client";

import { useCallback, useRef, useState } from "react";
import { GripVertical, Moon, Pause, Play, RotateCcw, Timer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import {
  FOCUS_DURATION_PRESETS,
  formatFocusTime,
  useWorkspaceUi,
  workspaceUi,
} from "./workspace-ui-store";

type Variant = "sidebar" | "floating";

/**
 * Pomodoro / focus-session widget.
 *
 * State lives entirely in `workspace-ui-store`; this component is pure
 * presentation across two surfaces:
 * - `sidebar` — a timer icon in the left sidebar that opens its own focus
 *   settings card (popover).
 * - `floating` — a free-floating, draggable widget shown during a focus session.
 */
export function FocusTimer({ variant = "sidebar" }: { variant?: Variant }) {
  const ui = useWorkspaceUi();

  const running = ui.focusStatus === "running";
  const paused = ui.focusStatus === "paused";
  const progress =
    ui.focusDurationSeconds > 0
      ? Math.min(
          100,
          ((ui.focusDurationSeconds - ui.focusRemainingSeconds) / ui.focusDurationSeconds) * 100,
        )
      : 0;

  if (variant === "floating") {
    return (
      <FloatingWidget
        running={running}
        progress={progress}
        remaining={ui.focusRemainingSeconds}
      />
    );
  }

  return <TimerPopover running={running} paused={paused} progress={progress} />;
}

/** Timer icon + its own focus-settings card (popover) in the left sidebar. */
function TimerPopover({
  running,
  paused,
  progress,
}: {
  running: boolean;
  paused: boolean;
  progress: number;
}) {
  const active = running || paused;

  return (
    <Popover>
      <PopoverTrigger
        aria-label="جلسه تمرکز"
        title="جلسه تمرکز"
        aria-pressed={active}
        className={cn(
          "grid size-10 place-items-center rounded-lg text-foreground/80 transition-colors hover:text-foreground",
          active && "text-primary",
        )}
      >
        <Timer className="size-5" aria-hidden="true" />
      </PopoverTrigger>

      <PopoverContent
        side="inline-start"
        align="end"
        sideOffset={8}
        className="w-72 rounded-2xl p-0 data-open:slide-in-from-left-8"
      >
        <div className="px-4 py-3">
          <Panel running={running} paused={paused} progress={progress} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Focus settings card — the full controls opened from the sidebar timer icon. */
function Panel({
  running,
  paused,
  progress,
}: {
  running: boolean;
  paused: boolean;
  progress: number;
}) {
  const ui = useWorkspaceUi();
  const toggle = () => (running ? workspaceUi.pauseFocus() : workspaceUi.startFocus());

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Timer className="size-4 text-muted-foreground" aria-hidden="true" />
          جلسه تمرکز
        </span>
        <span className="font-mono text-sm tabular-nums font-bold text-foreground">
          {formatFocusTime(ui.focusRemainingSeconds)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        {FOCUS_DURATION_PRESETS.map((minutes) => {
          const selected = ui.focusDurationSeconds === minutes * 60;
          return (
            <Button
              key={minutes}
              type="button"
              variant={selected ? "default" : "secondary"}
              size="sm"
              onClick={() => workspaceUi.setFocusDuration(minutes)}
              className="flex-1"
            >
              {minutes} دقیقه
            </Button>
          );
        })}
      </div>

      <Progress value={progress} aria-label="پیشرفت جلسه تمرکز" />

      <div className="flex items-center justify-between gap-2">
        <Button type="button" size="sm" onClick={toggle} className="flex-1">
          {running ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
          {running ? "توقف" : paused ? "ادامه" : "شروع"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => workspaceUi.resetFocus()}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          بازنشانی
        </Button>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-secondary/30 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <Moon className="size-3.5 text-muted-foreground" aria-hidden="true" />
          عدم مزاحمت
          <span className="text-muted-foreground">(خاموش‌کردن هشدارها)</span>
        </span>
        <Switch
          checked={ui.dnd}
          onCheckedChange={(checked) => {
            if (checked !== ui.dnd) workspaceUi.toggleDnd();
          }}
          aria-label="حالت عدم مزاحمت"
        />
      </div>
    </div>
  );
}

const RING_RADIUS = 28;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Free-floating, draggable focus widget.
 *
 * Idle/non-hover: zero background, border, and blur — only the timer digits and
 * a circular progress ring float over the workspace. Hovering reveals the
 * elevated `bg-card` surface, drag handle, quick presets (15m/25m/45m), and the
 * Start/Pause/Reset playback controls.
 */
function FloatingWidget({
  running,
  progress,
  remaining,
}: {
  running: boolean;
  progress: number;
  remaining: number;
}) {
  const ui = useWorkspaceUi();

  const [pos, setPos] = useState({ x: 96, y: 96 });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      e.preventDefault();
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: pos.x,
        origY: pos.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [pos.x, pos.y],
  );

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    setPos({
      x: drag.origX + (e.clientX - drag.startX),
      y: drag.origY + (e.clientY - drag.startY),
    });
  }, []);

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  // Only float while a focus session is running or paused.
  if (ui.focusStatus === "idle") return null;

  const toggle = () => (running ? workspaceUi.pauseFocus() : workspaceUi.startFocus());
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress / 100);

  return (
    <div
      className="group fixed z-40"
      style={{ left: pos.x, top: pos.y }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className={cn(
          "relative flex select-none flex-col items-center gap-2 rounded-2xl p-3 transition-all duration-300 ease-out",
          // Idle: fully transparent (no background / border / blur).
          "border border-transparent bg-transparent",
          // Hover: elevated semantic surface container.
          "hover:border-border hover:bg-card hover:shadow-[var(--shadow-elevation-md)] hover:backdrop-blur-md",
        )}
      >
        {/* Timer digits + progress ring (the only idle-visible content). */}
        <div className="relative grid place-items-center">
          <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
            <circle
              cx="32"
              cy="32"
              r={RING_RADIUS}
              className="fill-none stroke-border"
              strokeWidth="3"
            />
            <circle
              cx="32"
              cy="32"
              r={RING_RADIUS}
              className="fill-none stroke-primary transition-[stroke-dashoffset] duration-300 ease-linear"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center font-mono text-sm tabular-nums font-bold text-foreground">
            {formatFocusTime(remaining)}
          </span>
        </div>

        {/* Hover-revealed drag handle + quick presets. */}
        <div className="flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <span
            className="grid size-7 cursor-grab place-items-center text-muted-foreground active:cursor-grabbing"
            title="جابجایی ویجت"
            aria-label="جابجایی ویجت"
            onPointerDown={onPointerDown}
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </span>
          {FOCUS_DURATION_PRESETS.map((minutes) => {
            const selected = ui.focusDurationSeconds === minutes * 60;
            return (
              <button
                key={minutes}
                type="button"
                onClick={() => workspaceUi.setFocusDuration(minutes)}
                className={cn(
                  "rounded-md px-1.5 py-1 text-[11px] font-semibold tabular-nums transition-colors",
                  selected
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                {minutes}
              </button>
            );
          })}
        </div>

        {/* Hover-revealed playback controls. */}
        <div className="flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={running ? "توقف تمرکز" : "شروع تمرکز"}
            onClick={toggle}
          >
            {running ? (
              <Pause className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="بازنشانی تایمر"
            onClick={() => workspaceUi.resetFocus()}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-pressed={ui.dnd}
            aria-label="حالت عدم مزاحمت"
            className={cn(ui.dnd && "text-primary")}
            onClick={() => workspaceUi.toggleDnd()}
          >
            <Moon className={cn("size-4", ui.dnd && "fill-primary")} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

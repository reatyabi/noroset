import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { MicaWindow } from "./mica-window";
import { moduleBySlug } from "./modules";
import { AgentHireDialog } from "./agent-hire";

/**
 * Generic module surface body demonstrating the mandatory `empty` state (DS §7):
 * a clear Persian message plus the dual CTA (Manual Create + Marketplace AI Agent).
 * The module branding itself is rendered by the Suite Bar, not here (DS §3.1).
 */
export function ModuleWindow({ slug }: { slug: string }) {
  // NOTE: deliberately not named `module` — the bare name shadows the CJS global.
  const currentModule = moduleBySlug(slug);
  return (
    <MicaWindow>
      <Card className="win11-card h-full border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="text-lg font-black text-foreground">{currentModule.title}</CardTitle>
          <CardDescription className="leading-7">{currentModule.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-7 text-muted-foreground">
            هنوز موردی در این ماژول ساخته نشده است.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button>ایجاد دستی</Button>
            <AgentHireDialog />
          </div>
        </CardContent>
      </Card>
    </MicaWindow>
  );
}


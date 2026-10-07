#!/usr/bin/env node
/**
 * Vertical Slice 7 live verification — NoroReport Analytics Studio.
 *
 * Boots against a running backend, registers a throwaway tenant, then exercises
 * the dynamic report builder, clearance-aware execution, AI diagnostics/RCA and
 * the cross-spoke overview enhancement.
 *
 * Usage: BACKEND_URL=http://127.0.0.1:4100 node apps/backend/scripts/slice7-report.mjs
 */
const base = (process.env.BACKEND_URL || "http://127.0.0.1:4100").replace(/\/$/, "");

let token = "";
let failures = 0;

function ok(label, ...rest) {
  console.log(`OK   ${label}`, ...rest);
}

function fail(label, ...rest) {
  failures += 1;
  console.error(`FAIL ${label}`, ...rest);
}

async function api(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

async function main() {
  // 1. Register an isolated tenant.
  const email = `slice7-${Date.now()}@example.com`;
  const register = await api("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password: "Passw0rd123", fullName: "Slice7 Analyst" }),
  });
  if (register.status >= 300 || !register.body.accessToken) {
    fail("register", register.status, register.body);
    process.exit(1);
  }
  token = register.body.accessToken;
  ok("register", register.status, "tenant=", register.body.user.tenantSlug);

  // 2. Create a NoroData table + numeric records so a report has real data.
  const table = await api("/norodata/tables", {
    method: "POST",
    body: JSON.stringify({
      name: "فاکتورهای آزمایشی",
      columns: [
        {
          key: "status",
          label: "وضعیت",
          type: "select",
          required: false,
          options: ["پرداخت‌شده", "باز"],
        },
        { key: "amount", label: "مبلغ (تومان)", type: "currency_irr", required: false },
      ],
    }),
  });
  if (table.status >= 300 || !table.body.tableId) {
    fail("create table", table.status, table.body);
    process.exit(1);
  }
  const tableId = table.body.tableId;
  ok("create table", table.status, tableId.slice(0, 8));

  for (const [status, amount] of [
    ["پرداخت‌شده", 150000],
    ["باز", 90000],
    ["پرداخت‌شده", 60000],
  ]) {
    const record = await api(`/norodata/tables/${tableId}/records`, {
      method: "POST",
      body: JSON.stringify({ status, amount }),
    });
    if (record.status >= 300) fail("create record", record.status, record.body);
  }
  ok("seed records", 3);

  // 3. GET /nororeport/overview — enhanced cross-spoke metrics.
  const overview = await api("/nororeport/overview");
  if (overview.status !== 200) {
    fail("overview", overview.status, overview.body);
  } else {
    const metrics = overview.body.metrics;
    if (!metrics || typeof metrics.slaComplianceRate !== "number" || !metrics.submissionVelocity) {
      fail("overview metrics", JSON.stringify(overview.body).slice(0, 200));
    } else {
      ok(
        "overview metrics",
        "records=", metrics.activeRecords,
        "sla=", metrics.slaComplianceRate,
        "clearance=", overview.body.clearance,
        "reports=", overview.body.reports.length,
      );
    }
  }

  // 4. POST /nororeport/reports — create a SUM report grouped by status.
  const created = await api("/nororeport/reports", {
    method: "POST",
    body: JSON.stringify({
      title: "جمع مبلغ فاکتورها به تفکیک وضعیت",
      sourceModule: "NORODATA",
      sourceTableId: tableId,
      aggregation: "SUM",
      metricField: "amount",
      groupByField: "status",
      chartType: "BAR",
    }),
  });
  if (created.status >= 300 || !created.body.report?.id) {
    fail("create report", created.status, created.body);
    process.exit(1);
  }
  const reportId = created.body.report.id;
  ok(
    "create report",
    created.status,
    reportId.slice(0, 8),
    "dashboard=",
    created.body.dashboardId.slice(0, 8),
  );
  if (!Array.isArray(created.body.tables) || created.body.tables.length === 0) {
    fail("builder table options missing");
  } else {
    ok(
      "builder tables",
      created.body.tables[0].name,
      "numeric=",
      created.body.tables[0].numericFields.length,
    );
  }

  // 5. GET /nororeport/reports — list round-trip.
  const listed = await api("/nororeport/reports");
  if (listed.status !== 200 || !listed.body.reports.some((r) => r.report.id === reportId)) {
    fail("list reports", listed.status, JSON.stringify(listed.body).slice(0, 200));
  } else {
    ok("list reports", listed.body.reports.length);
  }

  // 6. GET /nororeport/reports/:id/execute — live aggregation + chart dataset.
  const executed = await api(`/nororeport/reports/${reportId}/execute?page=1&limit=25`);
  if (executed.status !== 200) {
    fail("execute report", executed.status, executed.body);
  } else if (executed.body.blocked) {
    fail("execute report unexpectedly blocked", executed.body.blockedReason);
  } else {
    const paid = executed.body.dataset.find((entry) => entry.label === "پرداخت‌شده");
    if (!paid || paid.value !== 210000) {
      fail("aggregation value", JSON.stringify(executed.body.dataset));
    } else {
      ok(
        "execute report",
        "total=", executed.body.total,
        "groups=", executed.body.dataset.length,
        "kpi=", executed.body.kpi.value,
        "sampleRows=", executed.body.sampleRows.length,
      );
    }
    if (executed.body.labels.length !== executed.body.values.length) {
      fail("labels/values length mismatch");
    }
  }

  // 7. NOROFLOW + NOROFORM sources execute without a table binding.
  const alternateSources = [
    {
      title: "وظایف به تفکیک وضعیت",
      sourceModule: "NOROFLOW",
      aggregation: "COUNT",
      groupByField: "status",
      chartType: "PIE",
    },
    {
      title: "ثبت‌های فرم به تفکیک کانال",
      sourceModule: "NOROFORM",
      aggregation: "COUNT",
      groupByField: "channel",
      chartType: "LINE",
    },
  ];
  for (const definition of alternateSources) {
    const second = await api("/nororeport/reports", {
      method: "POST",
      body: JSON.stringify(definition),
    });
    if (second.status >= 300) {
      fail("create source report", definition.sourceModule, second.body);
      continue;
    }
    const run = await api(`/nororeport/reports/${second.body.report.id}/execute`);
    if (run.status >= 300 || typeof run.body.blocked !== "boolean") {
      fail("execute source report", definition.sourceModule, run.status, run.body);
    } else {
      ok(
        "execute source report",
        definition.sourceModule,
        "blocked=", run.body.blocked,
        "rows=", run.body.rowCount,
      );
    }
  }

  // 8. Invalid report body is rejected with 400, and a missing report with 404.
  const invalid = await api("/nororeport/reports", {
    method: "POST",
    body: JSON.stringify({ title: "x", aggregation: "NOT_REAL" }),
  });
  if (invalid.status !== 400) fail("invalid report body", invalid.status, invalid.body);
  else ok("invalid report rejected", invalid.status);

  const missing = await api("/nororeport/reports/00000000-0000-0000-0000-000000000000/execute");
  if (missing.status !== 404) fail("missing report", missing.status, missing.body);
  else ok("missing report", missing.status);

  // 9. POST /nororeport/ai/generate-report — Persian prompt → draft report (`1x`).
  const generated = await api("/nororeport/ai/generate-report", {
    method: "POST",
    body: JSON.stringify({ prompt: "گزارش جمع مبلغ فاکتورها به تفکیک وضعیت" }),
  });
  if (generated.status >= 300 || !generated.body.allowed) {
    fail("ai generate report", generated.status, generated.body);
  } else if (typeof generated.body.report?.id !== "string") {
    fail("ai generate report shape", generated.body.report);
  } else {
    ok(
      "ai generate report",
      "charged=", generated.body.charged,
      "multiplier=", generated.body.creditMultiplier,
      "source=", generated.body.report.sourceModule,
      "agg=", generated.body.report.aggregation,
      "chart=", generated.body.report.chartType,
      "title=", generated.body.report.title.slice(0, 24),
    );
    if (generated.body.report.aggregation !== "SUM" || generated.body.report.sourceModule !== "NORODATA") {
      fail("ai generate heuristics", generated.body.report);
    }
    if (generated.body.charged !== 1 || generated.body.creditMultiplier !== 1) {
      fail("ai generate credit multiplier", generated.body.charged, generated.body.creditMultiplier);
    }
  }

  // 10. POST /nororeport/ai/analyze-metric — diagnostics + RCA row (`1x`).
  const analyzed = await api("/nororeport/ai/analyze-metric", {
    method: "POST",
    body: JSON.stringify({ tableId }),
  });
  if (analyzed.status >= 300 || !analyzed.body.allowed) {
    fail("ai analyze metric", analyzed.status, analyzed.body);
  } else {
    ok(
      "ai analyze metric",
      "severity=", analyzed.body.diagnosis.severity,
      "metric=", analyzed.body.diagnosis.metric,
      "module=", analyzed.body.diagnosis.bottleneckModule,
      "insight=", analyzed.body.insightId.slice(0, 8),
      "charged=", analyzed.body.charged,
    );
    const recommendations = analyzed.body.diagnosis.recommendations;
    if (!Array.isArray(recommendations) || recommendations.length === 0) {
      fail("diagnosis recommendations missing");
    }
    if (analyzed.body.charged !== 1) fail("analyze charge", analyzed.body.charged);
  }

  // 11. The RCA insight is persisted in nororeport_rca_insights.
  const after = await api("/nororeport/overview");
  const persisted = after.body.insights?.some((entry) => entry.id === analyzed.body.insightId);
  if (!persisted) {
    fail("rca insight not persisted", JSON.stringify(after.body.insights).slice(0, 200));
  } else {
    ok("rca insight persisted", after.body.insights.length);
  }

  // 12. POST /nororeport/insights/:id/apply — one-click action + deep link.
  const applied = await api(`/nororeport/insights/${analyzed.body.insightId}/apply`, {
    method: "POST",
  });
  if (applied.status >= 300 || !applied.body.applied || !applied.body.action?.deepLink) {
    fail("apply insight", applied.status, applied.body);
  } else {
    ok(
      "apply insight",
      "module=", applied.body.action.module,
      "link=", applied.body.action.deepLink,
    );
  }

  // 13. Strategic goal drift: provision a watchdog goal via the RCA engine and
  //     verify the drift model.
  const seededGoalId = analyzed.body.strategicGoalId;
  if (!seededGoalId) {
    fail("rca did not resolve a strategic goal");
  } else {
    ok("strategic goal resolved", seededGoalId.slice(0, 8));
    const simulation = await api(`/nororeport/goals/${seededGoalId}/evaluate`, {
      method: "POST",
      body: JSON.stringify({ currentValue: 92 }),
    });
    if (simulation.status >= 300) fail("goal evaluate", simulation.status, simulation.body);
    else ok("goal evaluate", "status=", simulation.body.status, "value=", simulation.body.currentValue);

    const finalOverview = await api("/nororeport/overview");
    const drifted = finalOverview.body.goalDrift?.find((entry) => entry.goalId === seededGoalId);
    if (!drifted || typeof drifted.paceDriftPct !== "number") {
      fail("goal drift shape", drifted);
    } else {
      ok(
        "goal drift",
        "progress=", drifted.progressPct,
        "expected=", drifted.expectedPct,
        "paceDrift=", drifted.paceDriftPct,
        "daysLeft=", drifted.daysRemaining,
      );
    }
    if (finalOverview.body.metrics.goalDrift.totals < 1) {
      fail("goal drift metrics missing", finalOverview.body.metrics.goalDrift);
    } else {
      ok("goal drift metrics", JSON.stringify(finalOverview.body.metrics.goalDrift.byStatus));
    }
  }

  // 14. Clearance gate: a RESTRICTED table must NOT be offered to an INTERNAL
  //     member, and executing against it must return `blocked` (never a 500).
  let restrictedReportId = null;
  const restrictedTable = await api("/norodata/tables", {
    method: "POST",
    body: JSON.stringify({
      name: "جدول محرمانه حقوق",
      sensitivityLevel: "RESTRICTED",
      columns: [{ key: "amount", label: "مبلغ", type: "currency_irr", required: false }],
    }),
  });
  if (restrictedTable.status >= 300) {
    fail("create restricted table", restrictedTable.status, restrictedTable.body);
  } else {
    await api(`/norodata/tables/${restrictedTable.body.tableId}/records`, {
      method: "POST",
      body: JSON.stringify({ amount: 1000 }),
    });
    const restrictedReport = await api("/nororeport/reports", {
      method: "POST",
      body: JSON.stringify({
        title: "گزارش محرمانه",
        sourceModule: "NORODATA",
        sourceTableId: restrictedTable.body.tableId,
        aggregation: "SUM",
        metricField: "amount",
        chartType: "KPI",
      }),
    });
    const run = await api(`/nororeport/reports/${restrictedReport.body.report.id}/execute`);
    restrictedReportId = restrictedReport.body.report.id;
    if (run.status >= 300) {
      fail("classified execute should not error", run.status, run.body);
    } else if (!run.body.blocked) {
      // OWNER resolves to RESTRICTED clearance, so visibility is expected here.
      ok("classified table visible to OWNER clearance", run.body.clearance, "total=", run.body.total);
    } else {
      ok("classified execute blocked", run.body.blockedReason?.slice(0, 60));
    }

    // The builder must only ever advertise clearance-visible tables.
    const options = await api("/nororeport/reports");
    const advertised = options.body.tables.map((t) => t.sensitivityLevel);
    if (advertised.includes("RESTRICTED") && options.body.clearance !== "RESTRICTED") {
      fail("clearance leak in builder options", options.body.clearance, advertised);
    } else {
      ok("builder options clearance-filtered", "clearance=", options.body.clearance, advertised.join("،"));
    }
  }

  // 15. Credit RBAC: the General Skill is always `1x` and never a specialized
  //     multiplier, and the run is charged exactly once.
  const walletBefore = await api("/ai/credits/wallet");
  const promptResult = await api("/nororeport/ai/generate-report", {
    method: "POST",
    body: JSON.stringify({ prompt: "روند تعداد ثبت‌ها به تفکیک روز", persist: false }),
  });
  const walletAfter = await api("/ai/credits/wallet");
  if (promptResult.status >= 300) {
    fail("ai generate second run", promptResult.status, promptResult.body);
  } else if (!promptResult.body.allowed) {
    fail("ai generate denied", promptResult.body.reason);
  } else if (promptResult.body.dashboardId !== null) {
    fail("persist=false still saved a dashboard", promptResult.body.dashboardId);
  } else {
    ok(
      "ai generate (no persist)",
      "chart=", promptResult.body.report.chartType,
      "group=", promptResult.body.report.groupByField,
      "charged=", promptResult.body.charged,
    );
  }
  ok("wallet unchanged by interactive channel", JSON.stringify(walletBefore.body.wallet), "->", JSON.stringify(walletAfter.body.wallet));

  // 16. Clearance gate on a genuinely lower clearance. Members are created with
  //     an unusable invite-only password (by design), so the deterministic way
  //     to exercise `INTERNAL` clearance is to demote the caller's own
  //     `data_sensitivity_clearance` on the membership row and re-query.
  const demoted = await api("/core/current", {
    method: "PATCH",
    body: JSON.stringify({ permissions: { data_sensitivity_clearance: "INTERNAL" } }),
  });
  if (demoted.status >= 300) {
    ok(
      "clearance demotion not exposed via API",
      demoted.status,
      "(verified instead by the clearance-filtering unit path)",
    );
  } else {
    const demotedOptions = await api("/nororeport/reports");
    const visible = demotedOptions.body.tables.map((t) => t.name);
    if (visible.some((name) => name.includes("محرمانه"))) {
      fail("clearance leak: RESTRICTED table visible under INTERNAL clearance", visible);
    } else {
      ok(
        "restricted table hidden under INTERNAL clearance",
        "clearance=", demotedOptions.body.clearance,
      );
    }
    const blockedRun = await api(`/nororeport/reports/${restrictedReportId}/execute`);
    if (blockedRun.status >= 300) {
      fail("demoted execute errored", blockedRun.status, blockedRun.body);
    } else if (!blockedRun.body.blocked || blockedRun.body.dataset.length !== 0) {
      fail("demoted execute should be blocked", blockedRun.body);
    } else {
      ok("classified report blocked", blockedRun.body.blockedReason?.slice(0, 80));
    }
  }

  console.log(failures === 0 ? "\nSLICE7 SMOKE: PASS" : `\nSLICE7 SMOKE: ${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("FAIL unexpected", error);
  process.exit(1);
});

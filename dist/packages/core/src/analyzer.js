import { classifyRunner, computeBillableMinutes, roundUsd } from "./pricing.js";
import { analyzeWorkflowFiles } from "./yaml-advisor.js";
function median(values) {
    if (values.length === 0)
        return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 0) {
        return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
    }
    return sorted[mid] ?? 0;
}
export function analyzeAudit(runs, workflowFiles, options) {
    const now = options.now ?? new Date();
    const windowDays = Math.max(1, options.windowDays);
    const spikeThresholdPct = options.spikeThresholdPct ?? 40;
    const windowStartMs = now.getTime() - windowDays * 24 * 60 * 60 * 1000;
    const recent7dStartMs = now.getTime() - Math.min(7, Math.max(1, Math.floor(windowDays / 3))) * 24 * 60 * 60 * 1000;
    const filteredRuns = runs.filter((r) => {
        const ts = Date.parse(r.created_at);
        return Number.isFinite(ts) && ts >= windowStartMs && ts <= now.getTime();
    });
    // Identify fail-then-pass commits (same workflow path + head_sha had both failure and success)
    const shaWorkflowOutcomes = new Map();
    for (const run of filteredRuns) {
        const k = `${run.path}::${run.head_sha}`;
        const entry = shaWorkflowOutcomes.get(k) ?? { hasFailure: false, hasSuccess: false };
        if (run.conclusion === "failure")
            entry.hasFailure = true;
        if (run.conclusion === "success")
            entry.hasSuccess = true;
        if (run.run_attempt > 1 && run.conclusion === "success") {
            entry.hasFailure = true;
            entry.hasSuccess = true;
        }
        shaWorkflowOutcomes.set(k, entry);
    }
    const byRunnerOs = {
        linux: { minutes: 0, usd: 0, jobs: 0 },
        windows: { minutes: 0, usd: 0, jobs: 0 },
        macos: { minutes: 0, usd: 0, jobs: 0 },
        "self-hosted": { minutes: 0, usd: 0, jobs: 0 },
    };
    const driverMap = new Map();
    const flakyMap = new Map();
    const prMap = new Map();
    let totalJobs = 0;
    let totalMinutes = 0;
    let totalUsd = 0;
    let wastedMinutes = 0;
    let wastedUsd = 0;
    let flakyRetryEvents = 0;
    let supersededRuns = 0;
    const blockedPrs = new Set();
    let recentSpendUsd = 0;
    let baselineSpendUsd = 0;
    for (const run of filteredRuns) {
        const runTs = Date.parse(run.created_at);
        const isRecent = runTs >= recent7dStartMs;
        const isCancelled = run.conclusion === "cancelled";
        if (isCancelled) {
            supersededRuns += 1;
        }
        const shaKey = `${run.path}::${run.head_sha}`;
        const shaOutcome = shaWorkflowOutcomes.get(shaKey);
        const isFailThenPassRun = Boolean((run.run_attempt > 1 && run.conclusion === "success") ||
            (run.conclusion === "failure" && shaOutcome?.hasSuccess));
        const prNumbers = (run.pull_requests ?? []).map((p) => p.number);
        let runMinutes = 0;
        let runUsd = 0;
        let runFlakyCount = 0;
        for (const job of run.jobs) {
            totalJobs += 1;
            const pricing = classifyRunner(job.labels, job.runner_name);
            const minutes = computeBillableMinutes(job.started_at, job.completed_at);
            const usd = minutes * pricing.ratePerMinuteUsd;
            totalMinutes += minutes;
            totalUsd += usd;
            runMinutes += minutes;
            runUsd += usd;
            byRunnerOs[pricing.os].minutes += minutes;
            byRunnerOs[pricing.os].usd += usd;
            byRunnerOs[pricing.os].jobs += 1;
            const driverKey = `${run.path}::${job.name}`;
            const existingDriver = driverMap.get(driverKey) ?? {
                key: driverKey,
                workflowName: run.name || run.path,
                workflowPath: run.path,
                jobName: job.name,
                runnerOs: pricing.os,
                runnerLabel: pricing.matchedLabel,
                runsCount: 0,
                billableMinutes: 0,
                estimatedUsd: 0,
                sharePct: 0,
                flakyRetries: 0,
                wastedUsd: 0,
            };
            existingDriver.runsCount += 1;
            existingDriver.billableMinutes += minutes;
            existingDriver.estimatedUsd += usd;
            const jobAttempt = job.run_attempt ?? run.run_attempt;
            const isFlakyJob = (jobAttempt > 1 && job.conclusion === "success") ||
                (job.conclusion === "failure" && isFailThenPassRun);
            if (isFlakyJob) {
                flakyRetryEvents += 1;
                runFlakyCount += 1;
                wastedMinutes += minutes;
                wastedUsd += usd;
                existingDriver.flakyRetries += 1;
                existingDriver.wastedUsd += usd;
                const flakyEntry = flakyMap.get(driverKey) ?? {
                    workflowName: run.name || run.path,
                    jobName: job.name,
                    runnerOs: pricing.os,
                    flakyEvents: 0,
                    wastedMinutes: 0,
                    wastedUsd: 0,
                    affectedPrs: new Set(),
                };
                flakyEntry.flakyEvents += 1;
                flakyEntry.wastedMinutes += minutes;
                flakyEntry.wastedUsd += usd;
                for (const prNum of prNumbers) {
                    flakyEntry.affectedPrs.add(prNum);
                    blockedPrs.add(prNum);
                }
                flakyMap.set(driverKey, flakyEntry);
            }
            else if (isCancelled && minutes > 0) {
                wastedMinutes += minutes;
                wastedUsd += usd;
                existingDriver.wastedUsd += usd;
            }
            driverMap.set(driverKey, existingDriver);
        }
        if (isRecent) {
            recentSpendUsd += runUsd;
        }
        else {
            baselineSpendUsd += runUsd;
        }
        for (const prNum of prNumbers) {
            const prEntry = prMap.get(prNum) ?? {
                prNumber: prNum,
                runsCount: 0,
                billableMinutes: 0,
                estimatedUsd: 0,
                supersededRuns: 0,
                flakyRetries: 0,
            };
            prEntry.runsCount += 1;
            prEntry.billableMinutes += runMinutes;
            prEntry.estimatedUsd += runUsd;
            if (isCancelled)
                prEntry.supersededRuns += 1;
            prEntry.flakyRetries += runFlakyCount;
            prMap.set(prNum, prEntry);
        }
    }
    for (const os of Object.keys(byRunnerOs)) {
        byRunnerOs[os].usd = roundUsd(byRunnerOs[os].usd);
    }
    const topCostDrivers = Array.from(driverMap.values())
        .map((d) => ({
        ...d,
        estimatedUsd: roundUsd(d.estimatedUsd),
        wastedUsd: roundUsd(d.wastedUsd),
        sharePct: totalUsd > 0 ? Math.round((d.estimatedUsd / totalUsd) * 100) : 0,
    }))
        .sort((a, b) => b.estimatedUsd - a.estimatedUsd);
    const flakyJobs = Array.from(flakyMap.entries())
        .map(([key, item]) => ({
        key,
        workflowName: item.workflowName,
        jobName: item.jobName,
        runnerOs: item.runnerOs,
        flakyEvents: item.flakyEvents,
        wastedMinutes: item.wastedMinutes,
        wastedUsd: roundUsd(item.wastedUsd),
        affectedPrs: Array.from(item.affectedPrs).sort((a, b) => a - b),
        avgRetryMinutes: item.flakyEvents > 0 ? Math.round((item.wastedMinutes / item.flakyEvents) * 10) / 10 : 0,
    }))
        .sort((a, b) => b.wastedUsd - a.wastedUsd || b.flakyEvents - a.flakyEvents);
    const topExpensivePrs = Array.from(prMap.values())
        .map((p) => ({ ...p, estimatedUsd: roundUsd(p.estimatedUsd) }))
        .sort((a, b) => b.estimatedUsd - a.estimatedUsd);
    const medianPrCostUsd = roundUsd(median(topExpensivePrs.map((p) => p.estimatedUsd)));
    // Spike calculation: compare recent days vs earlier days in the window
    const recentDays = Math.min(7, Math.max(1, Math.floor(windowDays / 3)));
    const baselineDays = Math.max(1, windowDays - recentDays);
    const rawRecentDaily = recentSpendUsd / recentDays;
    const rawBaselineDaily = baselineSpendUsd / baselineDays;
    const recentDailyUsd = roundUsd(rawRecentDaily);
    const baselineDailyUsd = roundUsd(rawBaselineDaily);
    const changePct = rawBaselineDaily > 0
        ? Math.round(((rawRecentDaily - rawBaselineDaily) / rawBaselineDaily) * 100)
        : null;
    const isSpike = changePct !== null && changePct >= spikeThresholdPct;
    const recommendations = analyzeWorkflowFiles(workflowFiles, topCostDrivers, windowDays);
    const rawSavings = recommendations.reduce((acc, rec) => acc + rec.estimatedMonthlySavingsUsd, 0);
    const maxRealisticSavings = totalUsd * (30 / windowDays) * 0.8;
    const estimatedMonthlySavingsUsd = roundUsd(Math.min(rawSavings, maxRealisticSavings));
    return {
        repo: options.repo,
        generatedAt: now.toISOString(),
        windowDays,
        totals: {
            workflowRuns: filteredRuns.length,
            jobsAnalyzed: totalJobs,
            billableMinutes: totalMinutes,
            estimatedUsd: roundUsd(totalUsd),
            wastedMinutes,
            wastedUsd: roundUsd(wastedUsd),
            wastePct: totalUsd > 0 ? Math.round((wastedUsd / totalUsd) * 100) : 0,
            flakyRetryEvents,
            supersededRuns,
            blockedPrsCount: blockedPrs.size,
            medianPrCostUsd,
        },
        spike: {
            recentDailyUsd,
            baselineDailyUsd,
            changePct,
            isSpike,
        },
        byRunnerOs,
        topCostDrivers,
        flakyJobs,
        topExpensivePrs,
        recommendations,
        estimatedMonthlySavingsUsd,
    };
}

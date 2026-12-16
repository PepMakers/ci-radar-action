function padRight(str, width) {
    if (str.length >= width)
        return str.slice(0, width - 1) + "…";
    return str + " ".repeat(width - str.length);
}
function fmtUsd(val) {
    return `$${val.toFixed(2)}`;
}
export function formatTerminalReport(report) {
    const lines = [];
    const hr = "=".repeat(72);
    lines.push(hr);
    lines.push(`CIRadar - GitHub Actions Audit (${report.windowDays}d) | ${report.repo}`);
    lines.push(hr);
    const spikeText = report.spike.changePct !== null
        ? `${report.spike.changePct >= 0 ? "+" : ""}${report.spike.changePct}% vs baseline${report.spike.isSpike ? " [SPIKE]" : ""}`
        : "n/a";
    lines.push(`Total Spend:     ${fmtUsd(report.totals.estimatedUsd)} (${report.totals.billableMinutes} billable min across ${report.totals.workflowRuns} runs / ${report.totals.jobsAnalyzed} jobs)`);
    lines.push(`Detected Waste:  ${fmtUsd(report.totals.wastedUsd)} (${report.totals.wastePct}% of bill) | Flaky retries: ${report.totals.flakyRetryEvents} | Cancelled runs: ${report.totals.supersededRuns}`);
    lines.push(`Recent Trend:    ${fmtUsd(report.spike.recentDailyUsd)}/day vs ${fmtUsd(report.spike.baselineDailyUsd)}/day (${spikeText})`);
    lines.push("");
    lines.push("TOP COST DRIVERS (WORKFLOW / JOB)");
    if (report.topCostDrivers.length === 0) {
        lines.push("  (no jobs found in selected window)");
    }
    else {
        for (const driver of report.topCostDrivers.slice(0, 6)) {
            const label = padRight(`${driver.workflowName} / ${driver.jobName}`, 42);
            const spend = padRight(fmtUsd(driver.estimatedUsd), 10);
            lines.push(`  ${label} ${spend} (${driver.sharePct}%, ${driver.billableMinutes}m, ${driver.runnerLabel})`);
        }
    }
    lines.push("");
    lines.push("FLAKY RETRY TAX (FAIL-THEN-PASS JOBS)");
    if (report.flakyJobs.length === 0) {
        lines.push("  No flaky retry events detected in this window.");
    }
    else {
        for (const flaky of report.flakyJobs.slice(0, 5)) {
            const label = padRight(`${flaky.workflowName} / ${flaky.jobName}`, 42);
            const spend = padRight(fmtUsd(flaky.wastedUsd), 10);
            lines.push(`  ${label} ${spend} (${flaky.flakyEvents} retries, ${flaky.wastedMinutes}m wasted, ${flaky.affectedPrs.length} PRs)`);
        }
    }
    lines.push("");
    lines.push(`QUICK FIXES DETECTED (EST. MONTHLY SAVINGS: ${fmtUsd(report.estimatedMonthlySavingsUsd)}/mo)`);
    if (report.recommendations.length === 0) {
        lines.push("  No obvious YAML waste patterns found.");
    }
    else {
        for (const rec of report.recommendations) {
            lines.push(`  [${rec.severity.toUpperCase()}] ${rec.title} (~${fmtUsd(rec.estimatedMonthlySavingsUsd)}/mo)`);
            lines.push(`         ${rec.reason}`);
            for (const diffLine of rec.yamlDiff.split("\n")) {
                lines.push(`         ${diffLine}`);
            }
        }
    }
    lines.push("");
    lines.push("Want real-time Slack spike alerts & PR cost guardrails? https://ci.pepmakers.com");
    lines.push(hr);
    return lines.join("\n");
}
export function formatMarkdownSummary(report) {
    const lines = [];
    lines.push(`## CIRadar GitHub Actions Audit (${report.windowDays}d) - \`${report.repo}\``);
    lines.push("");
    lines.push(`- **Estimated CI Spend:** \`${fmtUsd(report.totals.estimatedUsd)}\` (${report.totals.billableMinutes} billable min)`);
    lines.push(`- **Detected Waste:** \`${fmtUsd(report.totals.wastedUsd)}\` (${report.totals.wastePct}% of total - ${report.totals.flakyRetryEvents} flaky retries, ${report.totals.supersededRuns} cancelled runs)`);
    lines.push(`- **Estimated Monthly Savings from Quick Fixes:** \`${fmtUsd(report.estimatedMonthlySavingsUsd)}/mo\``);
    if (report.topCostDrivers.length > 0) {
        lines.push("");
        lines.push("### Top Cost Drivers");
        lines.push("| Workflow / Job | Runner | Runs | Billable Min | Est. Cost |");
        lines.push("|---|---|---:|---:|---:|");
        for (const d of report.topCostDrivers.slice(0, 6)) {
            lines.push(`| \`${d.workflowName} / ${d.jobName}\` | \`${d.runnerLabel}\` | ${d.runsCount} | ${d.billableMinutes} | **${fmtUsd(d.estimatedUsd)}** |`);
        }
    }
    if (report.recommendations.length > 0) {
        lines.push("");
        lines.push("### Recommended YAML Fixes");
        for (const rec of report.recommendations) {
            lines.push(`- **${rec.title}** (est. ~${fmtUsd(rec.estimatedMonthlySavingsUsd)}/mo): ${rec.reason}`);
            lines.push("```diff");
            lines.push(rec.yamlDiff);
            lines.push("```");
        }
    }
    return lines.join("\n");
}
export function formatPrGuardrailComment(pr, medianPrCostUsd) {
    const ratio = medianPrCostUsd > 0 ? `${(pr.estimatedUsd / medianPrCostUsd).toFixed(1)}x repo median` : "above baseline";
    const lines = [
        `### CIRadar CI Check - PR #${pr.prNumber}`,
        `- **CI Spend on this PR:** \`${fmtUsd(pr.estimatedUsd)}\` (${pr.billableMinutes} billable min across ${pr.runsCount} runs, ${ratio})`,
    ];
    if (pr.flakyRetries > 0) {
        lines.push(`- **Flaky Retries Detected:** ${pr.flakyRetries} retry event(s) slowed down this PR.`);
    }
    if (pr.supersededRuns > 0) {
        lines.push(`- **Superseded Runs:** ${pr.supersededRuns} cancelled run(s). Consider \`concurrency: cancel-in-progress: true\`.`);
    }
    return lines.join("\n");
}

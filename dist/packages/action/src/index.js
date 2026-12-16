import { appendFileSync } from "node:fs";
import { analyzeAudit, formatMarkdownSummary, formatTerminalReport, } from "../../core/src/index.js";
import { buildDemoDataset } from "../../cli/src/demo-data.js";
import { fetchGitHubAuditData } from "../../cli/src/github.js";
function setOutput(name, value) {
    const outputPath = process.env.GITHUB_OUTPUT;
    if (!outputPath)
        return;
    appendFileSync(outputPath, `${name}=${value}\n`, "utf8");
}
function appendSummary(markdown) {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryPath)
        return;
    appendFileSync(summaryPath, `${markdown}\n`, "utf8");
}
async function main() {
    const isDemo = process.argv.includes("--demo");
    const windowDays = Math.min(90, Math.max(1, Number(process.env.INPUT_DAYS) || 30));
    const rawMaxRuns = process.env["INPUT_MAX-RUNS"] ?? process.env.INPUT_MAX_RUNS;
    const maxRuns = Math.min(100, Math.max(5, Number(rawMaxRuns) || 50));
    const rawPostSummary = process.env["INPUT_POST-SUMMARY"] ?? process.env.INPUT_POST_SUMMARY ?? "true";
    const postSummary = rawPostSummary.toLowerCase() !== "false";
    const now = new Date();
    let repo;
    let runs;
    let workflowFiles;
    if (isDemo) {
        const demo = buildDemoDataset(now);
        repo = demo.repo;
        runs = demo.runs;
        workflowFiles = demo.workflowFiles;
    }
    else {
        repo = process.env.GITHUB_REPOSITORY ?? "";
        if (!repo || !repo.includes("/")) {
            throw new Error("GITHUB_REPOSITORY env var is required (owner/repo).");
        }
        const token = process.env["INPUT_GITHUB-TOKEN"] ||
            process.env.INPUT_GITHUB_TOKEN ||
            process.env.GITHUB_TOKEN ||
            undefined;
        const fetched = await fetchGitHubAuditData({
            repo,
            token,
            windowDays,
            maxRuns,
        });
        runs = fetched.runs;
        workflowFiles = fetched.workflowFiles;
    }
    const report = analyzeAudit(runs, workflowFiles, {
        repo,
        windowDays,
        now,
    });
    console.log(formatTerminalReport(report));
    setOutput("estimated-usd", report.totals.estimatedUsd.toFixed(2));
    setOutput("wasted-usd", report.totals.wastedUsd.toFixed(2));
    setOutput("flaky-retries", report.totals.flakyRetryEvents);
    setOutput("savings-usd", report.estimatedMonthlySavingsUsd.toFixed(2));
    if (postSummary) {
        const md = [
            formatMarkdownSummary(report),
            "",
            "---",
            "Powered by [CIRadar](https://ci.pepmakers.com) - want org-wide 90-day cost history, Slack/Telegram spike alerts, and PR cost guardrails for a flat `$29-$79/mo`? Join the Early Pilot at https://ci.pepmakers.com",
        ].join("\n");
        appendSummary(md);
    }
}
main().catch((err) => {
    console.error("::error::CIRadar Audit failed:", err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
});

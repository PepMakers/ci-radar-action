import { roundUsd } from "./pricing.js";
function hasPrOrPushTrigger(content) {
    return /(^|\n)\s*(pull_request|pull_request_target|push)\s*:/m.test(content) ||
        /on:\s*\[[^\]]*(pull_request|push)[^\]]*\]/m.test(content);
}
function hasConcurrencyCancel(content) {
    const hasConcurrency = /(^|\n)concurrency\s*:/m.test(content);
    const hasCancel = /cancel-in-progress\s*:\s*true/m.test(content);
    return hasConcurrency && hasCancel;
}
function hasMacosRunner(content) {
    return /runs-on\s*:[^\n]*macos/i.test(content) || /os\s*:\s*\[[^\]]*macos/i.test(content);
}
function hasCachingConfig(content) {
    return (/actions\/cache@/i.test(content) ||
        /(^|\n)\s*cache\s*:\s*['"]?(npm|pnpm|yarn|pip|poetry|cargo|go|gradle|maven)/im.test(content) ||
        /cache-from\s*:\s*type=gha/i.test(content) ||
        /Swatinem\/rust-cache/i.test(content));
}
function hasBuildOrInstallStep(content) {
    return /(npm ci|pnpm install|yarn install|pip install|docker\/build-push-action|cargo build|go test)/i.test(content);
}
export function analyzeWorkflowFiles(files, costDrivers, windowDays) {
    const recommendations = [];
    const monthScale = windowDays > 0 ? 30 / windowDays : 1;
    const spendByWorkflowPath = new Map();
    const macosSpendByWorkflowPath = new Map();
    for (const driver of costDrivers) {
        spendByWorkflowPath.set(driver.workflowPath, (spendByWorkflowPath.get(driver.workflowPath) ?? 0) + driver.estimatedUsd);
        if (driver.runnerOs === "macos") {
            macosSpendByWorkflowPath.set(driver.workflowPath, (macosSpendByWorkflowPath.get(driver.workflowPath) ?? 0) + driver.estimatedUsd);
        }
    }
    for (const file of files) {
        const wfMonthlySpend = (spendByWorkflowPath.get(file.path) ?? 0) * monthScale;
        const macosMonthlySpend = (macosSpendByWorkflowPath.get(file.path) ?? 0) * monthScale;
        if (hasPrOrPushTrigger(file.path ? file.content : "") && !hasConcurrencyCancel(file.content)) {
            const estSavings = roundUsd(wfMonthlySpend * 0.22);
            recommendations.push({
                id: `concurrency:${file.path}`,
                rule: "missing-concurrency",
                severity: "high",
                workflowPath: file.path,
                title: `Add concurrency cancel-in-progress to ${file.path}`,
                reason: "Without cancel-in-progress, rapid pushes and AI-agent PR commits run redundant parallel pipelines to completion.",
                estimatedMonthlySavingsUsd: estSavings,
                yamlDiff: [
                    "+ concurrency:",
                    "+   group: ${{ github.workflow }}-${{ github.ref }}",
                    "+   cancel-in-progress: true",
                ].join("\n"),
            });
        }
        if (hasPrOrPushTrigger(file.content) && hasMacosRunner(file.content)) {
            const estSavings = roundUsd(macosMonthlySpend * 0.55);
            recommendations.push({
                id: `macos-pr:${file.path}`,
                rule: "macos-on-pr",
                severity: "high",
                workflowPath: file.path,
                title: `Gate expensive macOS runner in ${file.path} to main / merge_group`,
                reason: "macOS runners carry a 10x per-minute cost multiplier. Running them only on merge_group or main cuts spend drastically without losing release safety.",
                estimatedMonthlySavingsUsd: estSavings,
                yamlDiff: [
                    "- on: [push, pull_request]",
                    "+ on:",
                    "+   push:",
                    "+     branches: [main]",
                    "+   merge_group:",
                ].join("\n"),
            });
        }
        if (hasBuildOrInstallStep(file.content) && !hasCachingConfig(file.content)) {
            const estSavings = roundUsd(wfMonthlySpend * 0.15);
            recommendations.push({
                id: `cache:${file.path}`,
                rule: "missing-cache",
                severity: "medium",
                workflowPath: file.path,
                title: `Enable dependency or Docker layer caching in ${file.path}`,
                reason: "Install/build steps detected without actions/cache, setup-* cache, or GHA Docker cache. Caching typically saves 15-35% of build minutes.",
                estimatedMonthlySavingsUsd: estSavings,
                yamlDiff: [
                    "  - uses: actions/setup-node@v4",
                    "    with:",
                    "      node-version: 22",
                    "+     cache: 'pnpm'",
                ].join("\n"),
            });
        }
    }
    return recommendations.sort((a, b) => b.estimatedMonthlySavingsUsd - a.estimatedMonthlySavingsUsd);
}

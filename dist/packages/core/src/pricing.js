// Standard GitHub-hosted runner per-minute USD rates (public pricing reference)
const STANDARD_RATES = {
    linux: { rate: 0.008, label: "1x Linux" },
    windows: { rate: 0.016, label: "2x Windows" },
    macos: { rate: 0.08, label: "10x macOS" },
    "self-hosted": { rate: 0, label: "Self-hosted ($0 GH)" },
};
// Larger runner overrides by label pattern
const LARGER_RUNNER_PATTERNS = [
    { pattern: /macos.*xlarge|macos.*12-core/i, os: "macos", rate: 0.16, label: "20x macOS XL" },
    { pattern: /macos.*large/i, os: "macos", rate: 0.12, label: "15x macOS Large" },
    { pattern: /ubuntu.*64-?core|linux.*64-?core/i, os: "linux", rate: 0.256, label: "32x Linux 64-core" },
    { pattern: /ubuntu.*32-?core|linux.*32-?core/i, os: "linux", rate: 0.128, label: "16x Linux 32-core" },
    { pattern: /ubuntu.*16-?core|linux.*16-?core/i, os: "linux", rate: 0.064, label: "8x Linux 16-core" },
    { pattern: /ubuntu.*8-?core|linux.*8-?core/i, os: "linux", rate: 0.032, label: "4x Linux 8-core" },
    { pattern: /ubuntu.*4-?core|linux.*4-?core/i, os: "linux", rate: 0.016, label: "2x Linux 4-core" },
    { pattern: /windows.*16-?core/i, os: "windows", rate: 0.128, label: "16x Windows 16-core" },
    { pattern: /windows.*8-?core/i, os: "windows", rate: 0.064, label: "8x Windows 8-core" },
    { pattern: /windows.*4-?core/i, os: "windows", rate: 0.032, label: "4x Windows 4-core" },
];
export function classifyRunner(labels, runnerName) {
    const normalized = labels.map((l) => l.toLowerCase());
    const combined = [...normalized, (runnerName ?? "").toLowerCase()].join(" ");
    if (normalized.includes("self-hosted")) {
        return {
            os: "self-hosted",
            ratePerMinuteUsd: STANDARD_RATES["self-hosted"].rate,
            multiplierLabel: STANDARD_RATES["self-hosted"].label,
            matchedLabel: labels[0] ?? "self-hosted",
        };
    }
    for (const item of LARGER_RUNNER_PATTERNS) {
        if (item.pattern.test(combined)) {
            return {
                os: item.os,
                ratePerMinuteUsd: item.rate,
                multiplierLabel: item.label,
                matchedLabel: labels[0] ?? item.os,
            };
        }
    }
    if (combined.includes("macos")) {
        return {
            os: "macos",
            ratePerMinuteUsd: STANDARD_RATES.macos.rate,
            multiplierLabel: STANDARD_RATES.macos.label,
            matchedLabel: labels.find((l) => l.toLowerCase().includes("macos")) ?? "macos-latest",
        };
    }
    if (combined.includes("windows")) {
        return {
            os: "windows",
            ratePerMinuteUsd: STANDARD_RATES.windows.rate,
            multiplierLabel: STANDARD_RATES.windows.label,
            matchedLabel: labels.find((l) => l.toLowerCase().includes("windows")) ?? "windows-latest",
        };
    }
    return {
        os: "linux",
        ratePerMinuteUsd: STANDARD_RATES.linux.rate,
        multiplierLabel: STANDARD_RATES.linux.label,
        matchedLabel: labels[0] ?? "ubuntu-latest",
    };
}
/**
 * GitHub Actions bills each job by rounding execution time UP to the nearest whole minute.
 */
export function computeBillableMinutes(startedAt, completedAt) {
    if (!startedAt || !completedAt) {
        return 0;
    }
    const startMs = Date.parse(startedAt);
    const endMs = Date.parse(completedAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return 0;
    }
    const durationSec = (endMs - startMs) / 1000;
    return Math.max(1, Math.ceil(durationSec / 60));
}
export function roundUsd(value) {
    return Math.round(value * 100) / 100;
}

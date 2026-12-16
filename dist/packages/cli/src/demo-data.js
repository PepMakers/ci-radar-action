export function buildDemoDataset(now) {
    const runs = [];
    let runId = 1000;
    let jobId = 5000;
    const isoAgo = (daysAgo, extraMin = 0) => new Date(now.getTime() - daysAgo * 86400000 + extraMin * 60000).toISOString();
    // Baseline period (days 28 down to 8): steady Linux CI + occasional macOS
    for (let d = 28; d >= 8; d -= 1) {
        const start = isoAgo(d, 0);
        const end = isoAgo(d, 11);
        runs.push({
            id: runId++,
            name: "CI PR",
            path: ".github/workflows/ci-pr.yml",
            event: "pull_request",
            status: "completed",
            conclusion: "success",
            run_attempt: 1,
            head_sha: `base-sha-${d}`,
            head_branch: `feat/task-${d}`,
            created_at: start,
            updated_at: end,
            pull_requests: [{ number: 300 + d }],
            jobs: [
                {
                    id: jobId++,
                    run_id: runId - 1,
                    name: "integration-tests",
                    status: "completed",
                    conclusion: "success",
                    started_at: start,
                    completed_at: end,
                    labels: ["ubuntu-latest"],
                },
            ],
        });
    }
    // Recent 7 days: spike from macOS E2E on every PR + flaky retries + cancelled AI PR runs
    for (let d = 6; d >= 0; d -= 1) {
        for (let k = 0; k < 3; k += 1) {
            const prNum = 410 + d * 3 + k;
            const sha = `recent-sha-${d}-${k}`;
            // 1) Expensive macOS E2E run on every PR
            const e2eStart = isoAgo(d, k * 45);
            const e2eEnd = isoAgo(d, k * 45 + 14);
            runs.push({
                id: runId++,
                name: "E2E Playwright",
                path: ".github/workflows/e2e-playwright.yml",
                event: "pull_request",
                status: "completed",
                conclusion: "success",
                run_attempt: 1,
                head_sha: sha,
                head_branch: `ai/pr-${prNum}`,
                created_at: e2eStart,
                updated_at: e2eEnd,
                pull_requests: [{ number: prNum }],
                jobs: [
                    {
                        id: jobId++,
                        run_id: runId - 1,
                        name: "macos-14-matrix",
                        status: "completed",
                        conclusion: "success",
                        started_at: e2eStart,
                        completed_at: e2eEnd,
                        labels: ["macos-14"],
                    },
                ],
            });
            // 2) Flaky integration test (fail -> pass retry)
            if (k % 2 === 0) {
                const failStart = isoAgo(d, k * 45 + 2);
                const failEnd = isoAgo(d, k * 45 + 10);
                runs.push({
                    id: runId++,
                    name: "CI PR",
                    path: ".github/workflows/ci-pr.yml",
                    event: "pull_request",
                    status: "completed",
                    conclusion: "failure",
                    run_attempt: 1,
                    head_sha: sha,
                    head_branch: `ai/pr-${prNum}`,
                    created_at: failStart,
                    updated_at: failEnd,
                    pull_requests: [{ number: prNum }],
                    jobs: [
                        {
                            id: jobId++,
                            run_id: runId - 1,
                            name: "integration-tests",
                            status: "completed",
                            conclusion: "failure",
                            started_at: failStart,
                            completed_at: failEnd,
                            labels: ["ubuntu-24.04-4-cores"],
                        },
                    ],
                });
                const passStart = isoAgo(d, k * 45 + 12);
                const passEnd = isoAgo(d, k * 45 + 20);
                runs.push({
                    id: runId++,
                    name: "CI PR",
                    path: ".github/workflows/ci-pr.yml",
                    event: "pull_request",
                    status: "completed",
                    conclusion: "success",
                    run_attempt: 2,
                    head_sha: sha,
                    head_branch: `ai/pr-${prNum}`,
                    created_at: passStart,
                    updated_at: passEnd,
                    pull_requests: [{ number: prNum }],
                    jobs: [
                        {
                            id: jobId++,
                            run_id: runId - 1,
                            name: "integration-tests",
                            status: "completed",
                            conclusion: "success",
                            started_at: passStart,
                            completed_at: passEnd,
                            labels: ["ubuntu-24.04-4-cores"],
                            run_attempt: 2,
                        },
                    ],
                });
            }
            // 3) Cancelled superseded run from rapid pushes
            if (k === 1) {
                const canStart = isoAgo(d, k * 45 + 5);
                const canEnd = isoAgo(d, k * 45 + 12);
                runs.push({
                    id: runId++,
                    name: "Deploy Preview",
                    path: ".github/workflows/deploy-preview.yml",
                    event: "pull_request",
                    status: "completed",
                    conclusion: "cancelled",
                    run_attempt: 1,
                    head_sha: `${sha}-old`,
                    head_branch: `ai/pr-${prNum}`,
                    created_at: canStart,
                    updated_at: canEnd,
                    pull_requests: [{ number: prNum }],
                    jobs: [
                        {
                            id: jobId++,
                            run_id: runId - 1,
                            name: "docker-build",
                            status: "completed",
                            conclusion: "cancelled",
                            started_at: canStart,
                            completed_at: canEnd,
                            labels: ["ubuntu-24.04-8-cores"],
                        },
                    ],
                });
            }
        }
    }
    const workflowFiles = [
        {
            path: ".github/workflows/e2e-playwright.yml",
            content: `name: E2E Playwright
on: [push, pull_request]
jobs:
  macos-14-matrix:
    runs-on: macos-14
    steps:
      - uses: actions/checkout@v4
      - run: pnpm install
      - run: npx playwright test
`,
        },
        {
            path: ".github/workflows/ci-pr.yml",
            content: `name: CI PR
on:
  pull_request:
jobs:
  integration-tests:
    runs-on: ubuntu-24.04-4-cores
    steps:
      - uses: actions/checkout@v4
      - run: pnpm install
      - run: pnpm test
`,
        },
        {
            path: ".github/workflows/deploy-preview.yml",
            content: `name: Deploy Preview
on:
  pull_request:
jobs:
  docker-build:
    runs-on: ubuntu-24.04-8-cores
    steps:
      - uses: actions/checkout@v4
      - uses: docker/build-push-action@v6
`,
        },
    ];
    return {
        repo: "acme/saas-platform (demo)",
        runs,
        workflowFiles,
    };
}

# CIRadar - GitHub Actions Cost & Flaky Audit

A lightweight, zero-dependency, read-only GitHub Action that audits your repository's GitHub Actions spend, detects fail-then-pass flaky retry waste, and outputs copy-paste YAML cost fixes straight into **GitHub Job Summary**.

- **Zero runner migration** - keep your existing `.github/workflows`
- **Read-only permissions** (`actions: read`, `contents: read`)
- **Per-job minute rounding** matching GitHub Actions billing rules (`Linux 1x`, `Windows 2x`, `macOS 10x`, larger runners, `self-hosted $0`)
- **Actionable YAML fixes** (`concurrency: cancel-in-progress`, caching, gating 10x macOS runners to `merge_group`)

Want org-wide 90-day cost history, real-time Slack/Telegram spend-spike alerts, and PR cost guardrails for a flat `$29-$79/mo` per org (zero per-committer tax)?
-> **Join the Early Pilot at [ci.pepmakers.com](https://ci.pepmakers.com)**

---

## Quick Start (4 lines of YAML)

Create `.github/workflows/ci-radar-audit.yml` in your repository:

```yaml
name: Weekly CI Cost & Flaky Audit

on:
  schedule:
    - cron: "0 9 * * 1" # Every Monday at 09:00 UTC
  workflow_dispatch:

permissions:
  actions: read
  contents: read

jobs:
  ci-radar-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: pepmakers/ci-radar-action@v1
        with:
          days: 30
```

Run it once manually from the **Actions** tab (`workflow_dispatch`) to see your 30-day audit report immediately in the **Job Summary**.

---

## Example Job Summary Output

![CIRadar GitHub Actions Job Summary Preview](./assets/job-summary-preview.png)

> ### CIRadar GitHub Actions Audit (30d) - `acme/saas-platform`
>
> - **Estimated CI Spend:** `$642.80` (11,420 billable min)
> - **Detected Waste:** `$218.40` (34% of total - 41 flaky retries, 18 cancelled runs)
> - **Estimated Monthly Savings from Quick Fixes:** `$195.00/mo`
>
> #### Top Cost Drivers
>
> | Workflow / Job | Runner | Runs | Billable Min | Est. Cost |
> |---|---|---:|---:|---:|
> | `E2E Playwright / macos-14-matrix` | `macos-14` | 312 | 3,551 | **$284.10** |
> | `CI PR / integration-tests` | `ubuntu-24.04-4-cores` | 480 | 6,140 | **$196.50** |
> | `Deploy Preview / docker-build` | `ubuntu-24.04-8-cores` | 210 | 3,193 | **$102.20** |

---

## Inputs

| Input | Default | Description |
|---|---|---|
| `github-token` | `${{ github.token }}` | Token with `actions: read` and `contents: read` permissions |
| `days` | `30` | Lookback window in days (`1` to `90`) |
| `max-runs` | `50` | Maximum workflow runs to inspect (`5` to `100`) |
| `post-summary` | `true` | Write Markdown report to `GITHUB_STEP_SUMMARY` |

## Outputs

| Output | Description |
|---|---|
| `estimated-usd` | Estimated GitHub Actions compute spend in USD for the window |
| `wasted-usd` | Estimated wasted spend in USD from flaky retries and cancelled runs |
| `flaky-retries` | Count of detected fail-then-pass flaky retry events |
| `savings-usd` | Estimated monthly savings in USD from suggested YAML fixes |

---

## Need Org-Wide Tracking & Slack/Telegram Alerts?

This Action is free for single-repo weekly audits. For teams running multiple repositories, **CIRadar** ([ci.pepmakers.com](https://ci.pepmakers.com)) provides:

- Org-wide cost breakdown across all repositories (90-day / 1-year history)
- Real-time Slack & Telegram alerts when daily CI spend spikes above baseline
- Per-PR cost attribution & flaky retry quarantine tracking
- Flat monthly pricing per GitHub org (`$29-$79/mo`, unlimited committers)

Questions or feedback? Reach out at `hello@pepmakers.com`.

## License

MIT - built by [PepMakers](https://ci.pepmakers.com).

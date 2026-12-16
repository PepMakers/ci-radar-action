const API_BASE = "https://api.github.com";
async function ghGet(url, token) {
    const headers = {
        Accept: "application/vnd.github+json",
        "User-Agent": "CIRadar-CLI/0.1.0",
        "X-GitHub-Api-Version": "2022-11-28",
    };
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(url, { headers });
    if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`GitHub API ${res.status} for ${url}: ${body.slice(0, 200)}`);
    }
    return (await res.json());
}
async function mapConcurrent(items, limit, fn) {
    const results = new Array(items.length);
    let idx = 0;
    async function worker() {
        while (idx < items.length) {
            const current = idx;
            idx += 1;
            results[current] = await fn(items[current]);
        }
    }
    const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
    await Promise.all(workers);
    return results;
}
export async function fetchGitHubAuditData(options) {
    const { repo, token, windowDays, maxRuns } = options;
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
    const rawRuns = [];
    let page = 1;
    const perPage = Math.min(100, maxRuns);
    while (rawRuns.length < maxRuns) {
        const url = `${API_BASE}/repos/${repo}/actions/runs?created=%3E%3D${since}&per_page=${perPage}&page=${page}`;
        const data = await ghGet(url, token);
        if (!data.workflow_runs || data.workflow_runs.length === 0) {
            break;
        }
        rawRuns.push(...data.workflow_runs);
        if (data.workflow_runs.length < perPage) {
            break;
        }
        page += 1;
    }
    const cappedRuns = rawRuns.slice(0, maxRuns);
    const runs = await mapConcurrent(cappedRuns, 6, async (run) => {
        const jobsUrl = `${API_BASE}/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`;
        let jobs = [];
        try {
            const jobsRes = await ghGet(jobsUrl, token);
            jobs = (jobsRes.jobs ?? []).map((j) => ({
                id: j.id,
                run_id: j.run_id,
                name: j.name,
                status: j.status,
                conclusion: j.conclusion,
                started_at: j.started_at,
                completed_at: j.completed_at,
                labels: j.labels ?? [],
                runner_name: j.runner_name ?? null,
                run_attempt: j.run_attempt,
            }));
        }
        catch {
            jobs = [];
        }
        return {
            id: run.id,
            name: run.name,
            path: run.path,
            event: run.event,
            status: run.status,
            conclusion: run.conclusion,
            run_attempt: run.run_attempt ?? 1,
            head_sha: run.head_sha,
            head_branch: run.head_branch,
            created_at: run.created_at,
            updated_at: run.updated_at,
            html_url: run.html_url,
            pull_requests: run.pull_requests ?? [],
            jobs,
        };
    });
    // Fetch .github/workflows/*.yml files for static YAML advice
    const workflowFiles = [];
    try {
        const dirUrl = `${API_BASE}/repos/${repo}/contents/.github/workflows`;
        const items = await ghGet(dirUrl, token);
        const yamlItems = items.filter((i) => i.type === "file" && /\.(ya?ml)$/i.test(i.name) && i.download_url);
        const fetched = await mapConcurrent(yamlItems, 4, async (item) => {
            const headers = { "User-Agent": "CIRadar-CLI/0.1.0" };
            if (token)
                headers.Authorization = `Bearer ${token}`;
            const res = await fetch(item.download_url, { headers });
            if (!res.ok)
                return null;
            const content = await res.text();
            return { path: item.path, content };
        });
        for (const file of fetched) {
            if (file)
                workflowFiles.push(file);
        }
    }
    catch {
        // Non-fatal: repository may not expose workflow files or token lacks contents:read
    }
    return { runs, workflowFiles };
}

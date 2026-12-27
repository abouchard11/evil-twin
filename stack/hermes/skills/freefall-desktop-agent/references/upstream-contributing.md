# Sending Freefall patches upstream

Upstream is `https://github.com/walidboulanouar/freefall` (MIT). Read its `CONTRIBUTING.md` from `origin/main` before sending; the policy changes.

## What earns credit

- Outside PRs are not merged as-is: the maintainer ports a change into their tree with its tests, names the PR in the commit and adds its author as a co-author (`Co-authored-by`). The PR body is the spec, so a clear problem statement plus tests matter more than matching their tree byte-for-byte.
- Credit attaches to the GitHub PR author (Alex's account is `abouchard11`, commit author `Alex Bouchard <alex@midnightdev.dev>`). No AI trailers.
- A `Co-authored-by` line in a batched port is easy to miss and does not count as authorship in GitHub's commit history or contributor graph. The only visible credit is a **merge through the original PR** (squash is fine); the fallback ask is that each port names its PR (e.g. `from #2891`), which `CONTRIBUTING.md` says it should. Raise this once, concretely; don't repeat it in every thread.
- Skip anything upstream already has: `git fetch origin && git log -S "<identifier>" origin/main -- <file>` first. A duplicate PR earns nothing.

## Procedure

1. `git fetch origin`. Give each surviving patch its own branch off the fresh `origin/main` in a worktree: `git worktree add ~/projects/_wt/freefall-pr-<name> -b pr/<name> origin/main` — never open a PR from the old 0.2.0 base.
2. `git cherry-pick <sha>` in the worktree. Expect conflicts in fast-moving client files (`Capture.swift` especially): keep upstream's newer code (new params, quiet-stream watchdog, redaction branches) and thread the patch through it; do not take the old hunk wholesale. Verify the diff against `origin/main` still touches only the intended files.
3. Test in the worktree with the clean env (see SKILL.md): from the worktree root `make ci-swift` runs the `@State` lint, `swift build --package-path app` and `app/scripts/test.sh`; start with `./scripts/test.sh --filter "<Suite>"`, then the full suite (Swift, ~700 tests). Swift-only patches leave Python and Rust untouched, so the Swift gate is what to run and what to report in the PR checklist. `FlightDispatchTests.clickRunsWhileTheCompanionIsStillFlying` has a 150 ms bound that can miss under full-suite load on a busy Mac and pass on rerun — name it as a load flake, not a patch failure.
4. One fork serves all PRs: `gh repo fork walidboulanouar/freefall --clone=false` (passing `--remote` together with the repo argument is rejected). Add a `fork` remote once, then `git push -u fork pr/<name>`.
5. Open the PR following `.github/pull_request_template.md`: `## What and why`, `## Related work` (link related issues and say when another open PR touches the same function), `## How it was tested` (commands, platform, counts, flakes), `## Checklist` with honest ticks — the `make ci` line can say the Swift gate passed and Python/Rust are untouched. `gh pr create --repo walidboulanouar/freefall --base main --head abouchard11:pr/<name> --title "..." --body-file <file>`; later edits use `gh pr edit <n> --body-file <file>`.
6. Verify: `gh pr view <n> --repo walidboulanouar/freefall --json state,mergeable,headRefOid,author,reviewDecision,statusCheckRollup` and `gh pr checks <n>`. A first-time contributor's GitHub Actions runs show `conclusion: action_required` (list them with `gh api "repos/walidboulanouar/freefall/actions/runs?event=pull_request"`) and `statusCheckRollup` may carry only GitGuardian until the maintainer approves them — the repo's normal queue, not a failure. Readiness at a glance: `gh pr view <n> --json mergeable,mergeStateStatus,reviewDecision,labels,statusCheckRollup` — `mergeable: MERGEABLE` with every check `SUCCESS` and only `REVIEW_REQUIRED`/`BLOCKED` left means nothing more is needed from the contributor; it waits on the maintainer.

## Passing the PR quality check (CONTRIBUTING "What a PR needs")

The bar is enforced by `.github/scripts/pr_quality.py` (workflow `.github/workflows/pr-quality.yml`) on `origin/main`. Read that script rather than guessing, and evaluate a PR locally before editing its description:

```bash
cd ~/projects/_wt/freefall-<any-pr-worktree>
git show origin/main:.github/scripts/pr_quality.py > /tmp/pr_quality.py
gh pr view <n> -R walidboulanouar/freefall --json body --jq .body > /tmp/body.txt
gh api repos/walidboulanouar/freefall/pulls/<n>/files --paginate > /tmp/files.json
python3 - <<'EOF'
import json, subprocess, sys
sys.path.insert(0, '/tmp'); import pr_quality as pq
repo = 'walidboulanouar/freefall'
def labels(n):
    out = subprocess.check_output(['gh', 'api', f'repos/{repo}/issues/{n}/labels', '--jq', '[.[].name]'], text=True)
    return set(json.loads(out))
v = pq.evaluate(open('/tmp/body.txt').read(), json.load(open('/tmp/files.json')), repo, labels)
print(v.missing, v.score)
EOF
```

`missing=[]` with a full score means the description is complete. What the check wants, in its own terms: `## Agent log` (400+ chars), `## Demo video` (`.mp4/.mov/.webm` URL on any raw host, YouTube, Loom or Vimeo), `## Before and after proof` (40+ chars or a URL, and the PR must touch a test file), `## Impact` (a linked issue or substantial text), `## Commands to reproduce` (a fenced code block), `## Mac recording` whenever the diff touches `app/` (video URL + macOS version + chip). A key-looking token anywhere in the body fails `secret`.

- **Protected areas need a `go` issue.** Input, capture, safety, permissions, release, signing and CI files (e.g. `Capture.swift`) add `protected` unless the body references an issue carrying the `go` label. Only a maintainer adds `go`; a PR linked to an unlabeled issue still scores short of complete. To ask: open an issue in the maintainer's style (bottleneck + approach, one topic per PR), link it at the top of the PR body as `Fixes #N.` / `Closes #N.`, and ping the reviewer in a comment on the issue.
- **Pre-workflow PRs get no comment and no labels.** The workflow only logs `short of the bar` for PRs opened before it went live (or already asked by a maintainer), so absence of a `needs-evidence` comment does not mean the description complies — run the evaluator.
- **After editing the body** (`gh pr edit <n> --body-file`) re-run the evaluator, and confirm the workflow re-run: `gh run list --workflow pr-quality.yml --limit 3` and `gh run view <id> --log | grep -E 'complete|short|score'`. Keep the checklist honest: after a new commit, update any `make ci` passed-on-`<sha>` line to the new head and re-point evidence links the commit touched.

## Contribution audit (what has actually counted)

When Alex asks how much has been contributed (or whether it was worth it), compute from the live repo and never from memory:

```bash
R=walidboulanouar/freefall
gh api "search/issues?q=repo:$R+is:pr+author:abouchard11&per_page=100" --jq '.total_count'
for n in <prs>; do gh pr view $n -R $R --json additions,deletions,changedFiles,commits,reviewDecision,mergeable,mergeStateStatus,labels,headRefOid; done
gh api repos/$R/pulls/<n>/files --paginate > /tmp/files.json   # split by filename ('/Tests/' or 'Tests.swift' = test lines; count '@Test' added in patches = new test cases; rest = prod)
cd <worktree> && git log origin/main --grep=abouchard11 --oneline    # co-author credit actually on main
git show -s --format='%B' <sha> | grep -c '^Co-authored-by:'        # how many co-authors share the batch commit
git log origin/main --since=<first-date> --shortstat --format='' | awk '{i+=$4; d+=$6} END {print i, d}'   # repo churn for scale
gh api "search/issues?q=repo:$R+is:pr+is:merged+merged:>=<date>&per_page=1" --jq .total_count
gh api "search/issues?q=repo:$R+is:pr+is:open&per_page=1" --jq .total_count
```

- Report three separate ledgers: (a) open PRs authored (lines, prod vs tests, commits, files, review state), (b) work actually adopted on `main` (only what `git log origin/main --grep=abouchard11` finds — typically one batch commit whose body carries the `Co-authored-by` and no PR numbers), (c) side contributions (patches or comments adapted into someone else's open PR — grep PR comments for "adapted in <sha>" and `git show <sha>` for a `Co-authored-by: Alex Bouchard` trailer). Merged-PR count stays 0 until a maintainer merges through GitHub.
- Grade on evidence, not adjectives: a PR with a before/after benchmark run in opposite orders, reviewer rounds adopted and an outside retest is "really good"; a safety fix with regression tests that answers every reviewer ask is "good"; docs/typo/rename is "average/filler". Give the share of changed lines per grade, and say plainly when nothing is merged yet.
- Quote the repo context so the number is honest: high-volume repo (thousands of open PRs, tens of commits and >100k lines added to main in a short window). Visibility, not quality, is the bottleneck.
- Existing evidence bundles live in `~/Documents/ChatGPT/Freefall/outputs/`: credit audits (`freefall-credit-review-*.md`), quality reviews (`quality-all-*/Freefall-review.html` with evidence ZIP and recordings) and combined CI runs (`combined-ci-*/`). Read them before re-deriving anything.

### Publishing the dashboard on Vercel

The Vercel CLI is installed and logged in as `midnightdev11` (scope `alexs-projects-987f2218`). Ship the single-file page as the project's `index.html`:

```bash
mkdir -p ~/Documents/ChatGPT/Freefall/outputs/contribution-site
cp ~/Documents/ChatGPT/Freefall/outputs/contribution-dashboard-<date>.html \
   ~/Documents/ChatGPT/Freefall/outputs/contribution-site/index.html
cd ~/Documents/ChatGPT/Freefall/outputs/contribution-site
vercel deploy --prod --yes --name <project-name>   # first time; later redeploys: vercel deploy --prod --yes
curl -s -o /tmp/dash.html -w '%{http_code} %{size_download}\n' https://<project-name>.vercel.app
```

- The clean project alias `https://<project-name>.vercel.app` is public; the per-deployment hash URL (`<project>-<hash>-<scope>.vercel.app`) sits behind Vercel login on this team, so test and share the alias. A 200 alone is not proof of the new content: grep the downloaded HTML for a phrase you just changed.
- Don't be misled by the CLI's tail saying "Promote to production": confirm with `vercel ls <project>` that the new deployment shows Environment `Production`, and `vercel inspect <url>` lists the alias.
- To update the copy in place, edit the HTML in `outputs/`, `cp` it over `contribution-site/index.html`, then `vercel deploy --prod --yes` again; no build step is needed for static HTML.
- Before sharing with the maintainer, deploy the neutral wording (see SKILL.md "Reporting an audit"); the public page is world-readable and indexed by link.

## Where the project talks
No official Discord server is published: not in README, CONTRIBUTING, repo docs, freefall.run, or the GitHub org. Outside contact is the GitHub PR/issue thread and the maintainer's X account `@WalidBou07` (Walid Boulanouar); say that plainly instead of sending Alex looking for a Discord invite, and ask him for the invite link if he insists a server exists. The only public Discord called Freefall is the Roblox "Freefall Softworks Community" (discord.gg/freefall), unrelated to the project — do not join it as if it were the maintainer's server.

## Watching for a reply

A cron job whose `monitor` is a script in the profile's `scripts/` (e.g. `freefall_pr_state.py`) gates pings without LLM cost: the script prints one deterministic line per PR from `gh pr view <n> --repo ... --json state,isDraft,mergeable,reviewDecision,comments,reviews,statusCheckRollup,mergedAt,closedAt,title` (no timestamps; sort checks by name), and the agent wakes only when that output changes; deliver to `inbox`. The first tick is a baseline, so tell the prompt to answer the unchanged baseline with one short "watcher armed" line. When a PR closes, check whether the maintainer closed it as landed — the ported commit names the PR and adds Alex as co-author.

## Open upstream PRs from this Mac

As of 26 Dec 2026 (re-read GitHub before quoting; heads move daily):

- `#2890` — separate changed rects (`pr/changed-rects`), head `3cb8118`; +579/−49 lines, 8 files, 18 tests; MERGEABLE, green checks, REVIEW_REQUIRED. Linked `Fixes #3183` (opened by Alex, awaiting maintainer `go`) → PR-quality 8/9 (`protected` missing). No reviewer response yet.
- `#2891` — idle CPU overlay timer + heartbeat JPEG reuse (`pr/idle-cpu`), head `d83c6f6`; +1,233/−47 lines, 10 files, 38 tests; label `ready-for-review`, `Closes #3166` (go) → 9/9. Two review rounds from @dahani9091, outside retest by @Joaov41. Full `make ci: PASS` locally on `d83c6f6` (799 Swift tests, 8,036 Python, coverage 90.06%).
- `#3011` — Mac capture recovery (`pr/mac-screen-recovery`), head `c997dee`; +852/−47 lines, 7 files, 25 tests; MERGEABLE, green checks, REVIEW_REQUIRED. Linked `Fixes #3184` (opened by Alex, awaiting `go`) → 8/9.
- The TypeSafe Jev images header was already upstream, so it was not sent.
- Prior credit on `main`: `75d63e7` (batch commit, nine `Co-authored-by` lines incl. abouchard11, no PR numbers); caret fix `f599e95` adopted in open PR #250; side comments on #1961 (OCR) and #2728 (bench).
- Public dashboard (Vercel, built 26 Dec 2026): https://freefall-contribution.vercel.app — source `~/Documents/ChatGPT/Freefall/outputs/contribution-site/index.html`; project `freefall-contribution` under `midnightdev11`; the clean alias is public, the hash deployment URL sits behind Vercel login.
- Walid email thread: threadId `1a2ad36c2f0910de` (to walid@ayautomate.com; first email “Freefall macOS contributions and ongoing collaboration”, then follow-ups incl. the dashboard link). No reply from Walid as of 26 Dec 03:40 UTC.

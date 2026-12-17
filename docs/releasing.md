# Releasing

Releases, version bumps, `CHANGELOG.md` and GitHub Release notes are automated with [release-please](https://github.com/googleapis/release-please). It derives everything from the [Conventional Commits](../AGENTS.md#4-commit-message-conventions) on `main`.

- Workflow: [`.github/workflows/release.yml`](../.github/workflows/release.yml)
- Config: [`release-please-config.json`](../release-please-config.json) and [`.release-please-manifest.json`](../.release-please-manifest.json)
- PR title check: [`.github/workflows/pr-title.yml`](../.github/workflows/pr-title.yml)

## How a release happens

1. Feature PRs are **squash-merged** into `main`. The PR title becomes the commit message, so it must be a valid Conventional Commit (enforced by the `PR Title` check).
2. On every push to `main`, release-please opens or updates a single **Release PR** (`chore(main): release X.Y.Z`) containing the `package.json` version bump and the new `CHANGELOG.md` section.
3. **Merging the Release PR is the release.** release-please then tags `vX.Y.Z` and publishes the GitHub Release with the notes. The tag triggers the Docker image publish in [`ci.yml`](../.github/workflows/ci.yml).

## Which commits release

| Commit type | Version effect | In notes |
|---|---|---|
| `feat` | minor (while `< 1.0.0`) | Features |
| `fix` | patch | Bug Fixes |
| `perf` | patch | Performance |
| `refactor`, `docs`, `revert` | none on their own | listed |
| `devai`, `style`, `test`, `build`, `ci`, `chore` | none on their own | hidden |
| `type!:` or a `BREAKING CHANGE:` footer | minor while `< 1.0.0`, major after | listed |

If no releasable commit landed since the last release, no Release PR is opened.

To force a version (e.g. the 1.0 cut), add a `Release-As: 1.0.0` footer to a commit or PR body.

## One-time GitHub setup

- **Settings → General → Pull Requests**: default squash commit message = *Pull request title*. Prefer squash over rebase merging.
- **Settings → Actions → General → Workflow permissions**: nothing required with the PAT below. Keep the read-only default; the workflows declare their own `permissions:`. Only if running without the PAT, tick *Allow GitHub Actions to create and approve pull requests*.
- **Secret `RELEASE_PLEASE_TOKEN`**: a fine-grained PAT limited to this repo with Contents, Pull requests and Issues read & write. Without it the workflow falls back to `GITHUB_TOKEN`, but then the Release PR gets no CI checks and the tag does **not** trigger the Docker publish. The PAT expires; renew it before then.
- **Rulesets** (`main`): the Release PR must be mergeable by the maintainer. Optionally add the `Conventional PR Title` check as required.

## Notes

- `bootstrap-sha` in the config limits the first changelog to commits after the prototype history. Remove it to include the full history in the first release.
- Tags have no component prefix (`v0.2.0`, not `space-game-v0.2.0`) so they match the `v*.*.*` trigger in `ci.yml`.

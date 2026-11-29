#!/usr/bin/env bash
# One-time publish to GitHub Pages using the box's gh login (gh auth login --scopes repo,workflow).
# Creates a PUBLIC repo (vaagai-media, or vaagai-media-site if taken), pushes, enables Pages (GitHub Actions source)
# and runs the update/deploy workflow once.
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER=$(gh api user -q .login)
NAME=vaagai-media
if gh repo view "$OWNER/$NAME" >/dev/null 2>&1; then NAME=vaagai-media-site; fi
if gh repo view "$OWNER/$NAME" >/dev/null 2>&1; then echo "both names taken: stop"; exit 1; fi
git add -A && (git diff --cached --quiet || git commit -qm "Vaagai Media site + GitHub Pages workflow")
gh repo create "$OWNER/$NAME" --public --description "Vaagai Media - news site auto-built from @vaagaimedia posts" --source . --remote origin --push
gh api -X POST "repos/$OWNER/$NAME/pages" -f build_type=workflow >/dev/null || gh api -X PUT "repos/$OWNER/$NAME/pages" -f build_type=workflow
sleep 5
gh workflow run pages.yml -R "$OWNER/$NAME" --ref main
echo "REPO=https://github.com/$OWNER/$NAME"
echo "SITE=https://$OWNER.github.io/$NAME/"

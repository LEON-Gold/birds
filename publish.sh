#!/bin/zsh
# Publish app/ to GitHub Pages (branch `pages`) without losing keys.json, which the app itself writes on `pages`
# through the GitHub API (sealed family keys; see app/js/store.js). Run from the repo root, on main, after «تایید».
set -e
cd "${0:A:h}"
G=(git -c http.version=HTTP/1.1)
$G fetch -q origin pages main
if git cat-file -e origin/pages:keys.json 2>/dev/null; then
  git show origin/pages:keys.json > app/keys.json
  if ! git diff --quiet -- app/keys.json || ! git ls-files --error-unmatch app/keys.json >/dev/null 2>&1; then
    git add app/keys.json && git commit -q -m "keys.json: copy from the live pages branch before publishing"
  fi
fi
$G push -q origin HEAD:main
git branch -D pages -q 2>/dev/null || true
git subtree split --prefix app -b pages -q
$G push -q -f origin pages
echo "published $(git rev-parse --short HEAD)"

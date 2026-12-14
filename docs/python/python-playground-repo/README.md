# python.yotasage.com

The Python playground of [yotasage.github.io](https://yotasage.github.io/), at its own address:
**https://python.yotasage.com/python/main**. Python runs in your browser (Pyodide); your code and files stay on your
device. It has its own address so that code you run there cannot reach the storage of the other tools.

## Where the code is

Nowhere in this repository. The playground is built from the public repository
[yotasage/yotasage.github.io](https://github.com/yotasage/yotasage.github.io) (its plan:
[docs/python/move.md](https://github.com/yotasage/yotasage.github.io/blob/main/docs/python/move.md)). Report problems
and send changes there. This repository holds only the workflow that builds and publishes the site, and
`built-from.txt`, the commit of the site repository that is live now.

## How it is built

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) checks out the site repository, runs its checks, builds
the static export with `NEXT_PUBLIC_PYTHON_STANDALONE=1`, keeps only the playground's files with
`scripts/python-standalone.mjs` and deploys them to GitHub Pages. Links to the other tools go to yotasage.github.io.

It runs:

- **once a day** (03:23 UTC): it builds only if the site's `main` has a new commit and the site's own deploy of that
  commit has passed. Otherwise the run ends after a few seconds;
- **when this repository's `main` changes** (other than `built-from.txt` and this README);
- **when you start it yourself**: Actions → "Build and deploy the playground" → Run workflow.

Each deploy commits `built-from.txt`. These commits count as activity, which keeps the daily run switched on.

## Building now, or from another branch

Actions → "Build and deploy the playground" → **Run workflow**. Leave `ref` at `main`, or give another branch or a
full commit SHA of the site repository. Tick **force** to build a commit that is already live again.

## If the daily run has stopped

GitHub switches off scheduled workflows in public repositories after 60 days without activity. To switch it back
on, go to Actions → "Build and deploy the playground" and click **Enable workflow**, then run it once.

## Settings this needs

- Settings → Pages → Source: **GitHub Actions**. Custom domain `python.yotasage.com`, with **Enforce HTTPS** on.
- DNS: a CNAME record `python` → `yotasage.github.io`, DNS only.

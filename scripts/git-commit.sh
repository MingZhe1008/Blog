#!/usr/bin/env bash
# 仅处理已核对、已完整暂存的文件。路径相对仓库根目录，默认仅提交。
set -euo pipefail
fail() { printf '%s\n' "$1" >&2; exit 1; }

push=no
if [[ ${1:-} == --push ]]; then push=yes; shift; fi
[[ $# -ge 3 && ${2:-} == -- && $1 =~ [^[:space:]] ]] ||
  fail '用法：bash scripts/git-commit.sh [--push] "类型: 提交说明" -- 文件名 ...'
message=$1
shift 2
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ -z $(git rev-parse --show-prefix) ]] || fail '请检查脚本所在的仓库。'
export GIT_LITERAL_PATHSPECS=1
parent=$(git rev-parse --verify HEAD)
tree=$(git write-tree)
git diff --check "$parent" "$tree"

# Match literal paths, including whitespace, without ever adding workspace files.
git diff --no-renames --name-only -z "$parent" "$tree" | (
  count=0
  while IFS= read -r -d '' staged; do
    case "$staged" in
      data/*|public/uploads/*|public/imports/*|.env|.env.*|*.db) fail '暂存区含受保护文件，已中止。' ;;
    esac
    found=no
    for file in "$@"; do
      if [[ $file == "$staged" ]]; then found=yes; break; fi
    done
    [[ $found == yes ]] || fail '暂存区含未指定文件，已中止。'
    count=$((count+1))
  done
  [[ $count == "$#" ]] || fail '指定列表必须与暂存文件完全一致。'
)
git diff --quiet -- "$@" || fail '指定文件还有未暂存改动，已中止。'
if [[ $push == yes ]]; then
  branch=$(git symbolic-ref --quiet --short HEAD) || fail '分离状态不能推送。'
  remote=$(git config --get "branch.$branch.remote") || fail '当前分支缺少上游。'
  ref=$(git config --get "branch.$branch.merge") || fail '当前分支缺少上游。'
  [[ $remote != . && $remote != -* && $ref == refs/heads/* ]] || fail '上游配置不适用。'
  upstream=$(git ls-remote --exit-code --refs -- "$remote" "$ref")
  [[ $upstream == "$parent"$'\t'"$ref" ]] || fail '本地与上游不同步，已中止。'
fi

# A path-limited commit would re-read the working files. Commit exactly the
# reviewed snapshot and leave any concurrent staging in the real index.
private=$(mktemp -d)
index=$private/index
trap 'rm -f -- "$index" "$index.lock"; rmdir -- "$private"' EXIT
GIT_INDEX_FILE="$index" git read-tree "$tree"
[[ $(git rev-parse --verify HEAD) == "$parent" && $(git write-tree) == "$tree" ]] ||
  fail '分支或暂存区已改变，已中止。'
git diff --quiet -- "$@" || fail '检查期间指定文件已改变，已中止。'
GIT_INDEX_FILE="$index" git commit -m "$message"
commit=$(git rev-parse --verify HEAD)
[[ $(git show -s --format=%P "$commit") == "$parent" && $(git show -s --format=%T "$commit") == "$tree" ]] ||
  fail '提交期间发生其他变更，请核对提交内容，未推送。'
printf '已本地提交 %s\n' "$commit"
if [[ $push == yes ]]; then
  git push -- "$remote" "$commit:$ref"
  printf '已推送 %s\n' "$commit"
fi

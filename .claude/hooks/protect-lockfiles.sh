#!/bin/sh
# PreToolUse(Edit|Write|MultiEdit) 훅
# - 잠금 파일(lockfile)은 패키지 매니저만 고친다. 직접 편집을 차단한다.
# - 이웃 레포 수정 차단은 공통 플러그인 aic(protect-neighbors)가 한다.

INPUT=$(cat)

if command -v jq >/dev/null 2>&1; then
    FILE_PATH=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty')
else
    FILE_PATH=$(printf '%s' "$INPUT" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))')
fi

[ -n "$FILE_PATH" ] || exit 0

case "$FILE_PATH" in
    */package-lock.json|*/pnpm-lock.yaml|*/yarn.lock|*/bun.lockb|*/bun.lock|package-lock.json|pnpm-lock.yaml|yarn.lock)
        echo "차단: 잠금 파일($FILE_PATH)은 직접 편집하지 않는다. 의존성은 패키지 매니저 명령(add/remove/install)으로 바꾼다." >&2
        exit 2 ;;
esac

exit 0

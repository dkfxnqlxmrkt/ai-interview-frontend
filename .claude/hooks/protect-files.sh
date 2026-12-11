#!/bin/sh
# PreToolUse(Edit|Write|MultiEdit) 훅
# - 잠금 파일(lockfile)은 패키지 매니저만 고친다. 직접 편집을 차단한다.
# - 이웃 레포(backend·worker 등)는 이 세션에서 고치지 않는다. API 계약이 바뀌어야 하면 해당 레포에서 작업한다.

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

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
case "$FILE_PATH" in
    "$PROJECT_DIR"/*|/tmp/*) ;;
    */ai-interview-*/*)
        echo "차단: 이웃 레포 파일($FILE_PATH)은 frontend 세션에서 수정하지 않는다. 읽기만 하고, 변경이 필요하면 해당 레포에서 작업한다. (API 계약 변경은 Confluence 3-2 문서와 backend가 먼저)" >&2
        exit 2 ;;
esac

exit 0

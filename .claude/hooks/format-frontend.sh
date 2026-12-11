#!/bin/sh
# PostToolUse(Edit|Write|MultiEdit) 훅
# Claude가 수정한 프론트엔드 파일 하나만 Prettier로 포맷하고, 스크립트 파일은 ESLint로 자동 수정한다.
# 남은 ESLint 오류(문법 오류 포함)는 exit 2로 Claude에게 전달한다.
# 미사용 import·변수(no-unused-vars)는 편집 도중 생기는 경우가 많아 여기서는 보고하지 않는다.
# (커밋·PR 단계의 lint에서 잡는다)
# 타입 검사(tsc)는 파일 단위로 돌리기 무거워 여기서 하지 않는다. (커밋·PR 단계)

INPUT=$(cat)

if command -v jq >/dev/null 2>&1; then
    FILE_PATH=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty')
else
    FILE_PATH=$(printf '%s' "$INPUT" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))')
fi

case "$FILE_PATH" in
    */node_modules/*|*/.next/*|*/dist/*|*/build/*|*/coverage/*) exit 0 ;;
    *-lock.json|*.lock|*pnpm-lock.yaml) exit 0 ;;
esac

case "$FILE_PATH" in
    *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs) LINT=1 ;;
    *.css|*.scss|*.json|*.md|*.mdx|*.html|*.yaml|*.yml) LINT=0 ;;
    *) exit 0 ;;
esac

[ -f "$FILE_PATH" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# 레포 로컬에 설치된 도구만 쓴다. (의존성 설치 전이면 건너뛰고 커밋·PR 단계에서 확인)
PRETTIER=node_modules/.bin/prettier
ESLINT=node_modules/.bin/eslint

if [ -x "$PRETTIER" ]; then
    if ! OUTPUT=$("$PRETTIER" --write --log-level warn "$FILE_PATH" 2>&1); then
        echo "prettier 실패 (대부분 문법 오류): $FILE_PATH" >&2
        printf '%s\n' "$OUTPUT" | head -15 >&2
        exit 2
    fi
fi

[ "$LINT" = "1" ] || exit 0
[ -x "$ESLINT" ] || exit 0

# --quiet: 경고는 제외하고 오류만 본다.
OUTPUT=$("$ESLINT" --fix --quiet --no-warn-ignored "$FILE_PATH" 2>&1)
STATUS=$?
[ "$STATUS" -eq 0 ] && exit 0

# 설정 오류(ESLint 설정 없음 등, exit 2)는 편집을 막지 않는다.
if [ "$STATUS" -ne 1 ]; then
    echo "eslint 실행 오류(설정 확인 필요), 건너뜀: $(printf '%s' "$OUTPUT" | head -3)" >&2
    exit 0
fi

REMAINING=$(printf '%s\n' "$OUTPUT" | grep -E '^[[:space:]]+[0-9]+:[0-9]+[[:space:]]+error' | grep -v 'no-unused-vars')
if [ -n "$REMAINING" ]; then
    echo "eslint 오류가 남아 있다. 해당 위치를 고친다: $FILE_PATH" >&2
    printf '%s\n' "$REMAINING" | head -20 >&2
    exit 2
fi

exit 0

#!/usr/bin/env bash
# /pr 스킬용: PR 작성에 필요한 브랜치·이슈·변경 정보를 한 번에 모아 출력한다.
# 읽기 전용이다. 커밋·푸시·PR 생성은 하지 않는다.
# 사용법: pr-context.sh [base 브랜치, 기본 develop]
set -uo pipefail

BASE="${1:-develop}"
cd "$(git rev-parse --show-toplevel)" || exit 1

BRANCH=$(git branch --show-current)
echo "== 브랜치"
echo "current: ${BRANCH:-<detached>}"
if [[ "$BRANCH" == "main" || "$BRANCH" == "develop" || -z "$BRANCH" ]]; then
    echo "STOP: 작업 브랜치가 아니다."
    exit 2
fi

git fetch origin --quiet "$BASE" 2>/dev/null || echo "WARN: origin/$BASE fetch 실패 (오프라인?)"

echo
echo "== 작업 트리"
DIRTY=$(git status --porcelain)
if [[ -n "$DIRTY" ]]; then
    echo "dirty: yes"
    echo "$DIRTY"
else
    echo "dirty: no"
fi

echo
echo "== 관련 이슈 후보"
FROM_BRANCH=$(grep -oiE 'ais-[0-9]+' <<<"$BRANCH" | head -1 | tr '[:lower:]' '[:upper:]')
FROM_COMMITS=$(git log --format='%b' "origin/$BASE..HEAD" | grep -oE 'Refs: AIS-[0-9]+' | sed 's/Refs: //' | sort -u | tr '\n' ' ')
echo "branch: ${FROM_BRANCH:-없음}"
echo "commits: ${FROM_COMMITS:-없음}"

echo
echo "== develop과의 관계"
AHEAD=$(git rev-list --count "origin/$BASE..HEAD")
BEHIND=$(git rev-list --count "HEAD..origin/$BASE")
echo "ahead: $AHEAD"
echo "behind: $BEHIND"
[[ "$AHEAD" == "0" ]] && echo "STOP: $BASE 대비 새 커밋이 없다."
[[ "$BEHIND" != "0" ]] && echo "NOTE: $BASE이 앞서 있다. rebase 여부를 사용자에게 묻는다."

UPSTREAM=$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null || true)
if [[ -n "$UPSTREAM" ]]; then
    UNPUSHED=$(git rev-list --count "$UPSTREAM..HEAD")
    echo "upstream: $UPSTREAM (push 안 된 커밋 $UNPUSHED개)"
else
    echo "upstream: 없음 (첫 push 필요)"
fi

echo
echo "== 기존 PR"
if command -v gh >/dev/null 2>&1; then
    gh pr view --json number,state,url,title --template '{{.state}} #{{.number}} {{.title}} {{.url}}{{"\n"}}' 2>/dev/null || echo "없음"
else
    echo "WARN: gh 미설치"
fi

echo
echo "== 커밋"
git log --format='--- %h %s%n%b' "origin/$BASE..HEAD"

echo
echo "== 변경 파일"
git diff --stat "origin/$BASE...HEAD"

echo
echo "== 리뷰어 주의 항목 (해당 시 PR 본문에 반드시 기재)"
CHANGED=$(git diff --name-only "origin/$BASE...HEAD")
FOUND=0
flag() { # $1 제목, $2 패턴
    local hits
    hits=$(grep -E "$2" <<<"$CHANGED" || true)
    if [[ -n "$hits" ]]; then
        FOUND=1
        echo "[$1]"
        sed 's/^/  /' <<<"$hits"
    fi
}
# 경로는 CLAUDE.md "프로젝트 구조" 기준이다. 구조가 바뀌면 함께 고친다.
flag "API 계약 (요청·응답 타입·에러 처리, contracts.md와 일치 확인)" '^src/api/'
flag "인증·SSE (토큰 저장·갱신, 리다이렉트, 재연결)" '^src/auth/|[Ss]se|[Oo]auth|event-?source'
flag "브라우저 API (카메라·마이크·STT 권한·정리)" '^src/hooks/|([Mm]edia|[Ss]peech|[Ss]tt|STT|[Rr]ecognition|[Ww]ebcam|[Cc]amera)'
flag "라우트 (경로 추가·변경, OAuth 리다이렉트 경로)" '^src/(routes\.tsx|root-layout\.tsx|pages/)'
flag "설정 (새 환경변수 확인)" '^(\.env\.example|src/vite-env\.d\.ts|vite\.config\.ts)$'
flag "빌드·의존성" '^(package\.json|package-lock\.json|tsconfig[^/]*\.json|eslint\.config\.js|\.prettierrc\.json|index\.html|Dockerfile|Jenkinsfile|nginx[^/]*\.conf)$'
flag "shadcn/ui 원본 컴포넌트 수정 (꼭 필요한지 확인)" '^src/components/ui/'
[[ "$FOUND" == "0" ]] && echo "없음"
exit 0

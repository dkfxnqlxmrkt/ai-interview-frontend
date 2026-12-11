---
name: pr
description: 현재 작업 브랜치를 검증·푸시하고 PR 템플릿에 맞춰 develop 대상 Pull Request를 생성한다. 사용법 /pr [AIS-번호]
argument-hint: "[AIS-<번호>]"
disable-model-invocation: true
allowed-tools: Bash(.claude/skills/pr/scripts/pr-context.sh:*), Bash(git push -u origin HEAD), Bash(gh pr create:*)
---

# Pull Request 생성

추가 인자: $ARGUMENTS

## 절차

1. **PR 정보 수집**
   - 아래 스크립트로 브랜치·작업 트리·이슈 후보·develop과의 관계·기존 PR·커밋·변경 파일·리뷰어 주의 항목을 한 번에 모은다. 읽기 전용이다.
     ```bash
     .claude/skills/pr/scripts/pr-context.sh
     ```
   - `STOP:`이 출력되면(작업 브랜치가 아님, 새 커밋 없음) 이유를 알리고 중단한다.

2. **사전 확인** (1단계 출력 기준)
   - `dirty: yes`면 먼저 커밋할지 묻는다. 커밋한다면 `/commit` 스킬의 규칙(Conventional Commits + `Refs: AIS-<번호>` footer)을 따른다.
   - 기존 PR이 `OPEN`이면 URL만 알려주고 끝낸다. (새 커밋은 push만 하면 PR에 반영된다고 안내)
   - 기존 PR이 `MERGED`면 이미 병합된 브랜치에 커밋을 더한 것일 수 있으니 확인받는다. `CLOSED`이거나 없으면 계속한다.
   - `behind`가 0보다 크면 develop이 앞서 있다고 알리고 `git rebase origin/develop`을 할지 묻는다. 사용자가 원할 때만 rebase한다. rebase 후 push가 거부되면 force push는 하지 말고 사용자에게 넘긴다. (force push는 deny 설정됨)

3. **변경 내용 파악**
   - 커밋 메시지와 변경 파일을 읽고 작업 목적과 주요 변경 사항을 정리한다. 필요한 파일은 `git diff origin/develop...HEAD -- <path>`로 직접 본다.
   - "리뷰어 주의 항목"에 나온 항목은 본문 "주요 변경 사항"에 반드시 적는다.
     - API 계약: 요청·응답 타입, 엔드포인트, 에러 처리 변경 (contracts.md·3-2 문서와 일치하는지, backend 대응이 필요한지 적는다)
     - 인증·SSE: 토큰 저장·갱신, 리다이렉트, SSE 재연결 동작 변경
     - 브라우저 API: 카메라·마이크·음성 인식 권한·정리(cleanup) 동작 변경
     - 라우트: 경로 추가·변경 (OAuth 리다이렉트 경로는 backend 설정과 맞물린다)
     - 설정·의존성: 새 환경변수(`.env.example`), `package.json` 의존성 추가·버전 변경

4. **관련 이슈 결정**
   - `$ARGUMENTS`에 `AIS-<번호>`가 있으면 사용한다.
   - 없으면 1단계의 "관련 이슈 후보"(브랜치명, 커밋 footer)를 쓴다. 둘이 다르면 사용자에게 확인받는다.
   - 찾지 못하면 사용자에게 묻고, 이슈가 없다고 하면 `- 없음`으로 적는다.

5. **검증**
   - CLAUDE.md "검증 명령"의 포맷 검사·lint·타입 검사·테스트·빌드를 모두 실행한다.
   - 포맷·lint만 실패하면 자동 수정 후 `style` 커밋을 따로 만들지, 기존 커밋에 포함할지 묻는다.
   - 테스트·빌드를 못 돌렸거나 실패했으면, 그 사실과 실패한 테스트명을 본문 테스트 항목에 그대로 적는다. 결과를 추측해 적지 않는다.
   - 화면 변경이면 브라우저에서 직접 확인한 내용(화면·상태)을 본문에 적는다. 확인하지 않았으면 "브라우저 미확인"으로 적는다.
   - API 계약·인증·SSE에 닿는 변경인데 이 브랜치에서 `contract-reviewer`를 돌리지 않았으면 먼저 돌릴지 제안한다. 큰 변경이면 `/code-review` 셀프 리뷰도 제안한다.

6. **PR 생성**
   - 제목: Conventional Commits 형식, 72자 이내. Squash Merge 시 이 제목이 그대로 develop 커밋 제목이 된다.
     - 커밋이 하나면 그 제목을 쓴다. 여러 개면 전체를 대표하는 type/scope로 새로 쓴다.
   - 본문은 임시 파일에 작성한다. 레포 안에 파일을 만들지 않는다.
     ```bash
     BODY_FILE=$(mktemp)
     # 본문 작성 후
     git push -u origin HEAD
     gh pr create --base develop --title "<title>" --body-file "$BODY_FILE" --assignee @me
     ```
   - 본문은 `.github/pull_request_template.md`의 4개 항목을 모두 채운다. 서명·attribution 줄(예: Generated with Claude Code)은 넣지 않는다.
     ```markdown
     ## 작업 목적
     - ...

     ## 주요 변경 사항
     - ...

     ## 테스트 및 검증 결과
     - lint·타입 검사·테스트·빌드 통과 (테스트 n passed) / 실패 내용
     - 브라우저에서 확인한 화면·상태 (또는 "브라우저 미확인")

     ## 관련 이슈
     - [AIS-<번호>](https://dkfxnqlxmrkt.atlassian.net/browse/AIS-<번호>)
     ```

7. **결과 보고**
   - PR 번호, 제목, URL을 알려준다. 병합은 하지 않는다.
   - 병합 방법을 매번 같은 문구로 안내한다. IntelliJ의 squash 제목은 고정값(`풀 리퀘스트 병합 #n`)이라 PR 제목이 반영되지 않기 때문이다.
     > 병합: `gh pr merge <번호> --squash` (권장), 또는 IntelliJ에서 squash 제목을 `<PR 제목> (#<번호>)`로 직접 입력
     > 병합 후 `/finish`로 브랜치와 Jira를 정리하세요.
   - Jira 이슈에 PR 링크 댓글을 남길지 묻고, 원하면 addOrEditJiraIssueComment로 남긴다.

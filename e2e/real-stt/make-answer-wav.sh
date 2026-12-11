#!/usr/bin/env bash
# real-stt 가짜 마이크 입력용 한국어 음성 wav를 만든다. sudo·시스템 패키지 없이 pip만 쓴다.
#
#   bash e2e/real-stt/make-answer-wav.sh
#
# - gTTS(MIT, Google 번역 TTS 엔드포인트 호출 → mp3)로 문장을 합성하고,
#   imageio-ffmpeg(BSD-2, ffmpeg 정적 바이너리 포함)로 16kHz mono PCM wav로 바꾼다.
# - 합성 음성은 외부 서비스 출력이라 커밋하지 않는다 (fixtures/는 .gitignore). 필요할 때 이 스크립트로 다시 만든다.
# - 가상환경은 node_modules/.cache/e2e-tts에 만든다 (npm ci로 지워져도 다시 만든다).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VENV="$ROOT/node_modules/.cache/e2e-tts"
OUT="$ROOT/e2e/real-stt/fixtures/answer-ko.wav"
# 기대 키워드는 real-stt.spec.ts의 EXPECTED_KEYWORDS와 맞춘다
TEXT="${E2E_TTS_TEXT:-저는 사용자 경험을 개선하기 위해 데이터를 분석하고 팀원들과 협업하여 문제를 해결했습니다.}"

if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV"
fi
"$VENV/bin/pip" install --quiet --disable-pip-version-check 'gTTS==2.5.4' 'imageio-ffmpeg==0.8.2'

mkdir -p "$(dirname "$OUT")"
"$VENV/bin/python" -I - "$TEXT" "$OUT" <<'PY'
import os
import subprocess
import sys
import tempfile

import imageio_ffmpeg
from gtts import gTTS

text, out = sys.argv[1], sys.argv[2]
with tempfile.TemporaryDirectory() as tmp:
    mp3 = os.path.join(tmp, "answer.mp3")
    gTTS(text=text, lang="ko").save(mp3)
    # 앞 1초 무음(인식 시작 대기) + 뒤 2초 무음, 16kHz mono 16-bit PCM
    subprocess.run(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", mp3,
         "-af", "adelay=1000,apad=pad_dur=2", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", out],
        check=True,
    )
print(f"created {out}")
PY

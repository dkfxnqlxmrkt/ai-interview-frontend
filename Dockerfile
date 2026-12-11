# syntax=docker/dockerfile:1
# React(Vite) SPA 이미지 (AIS-45). 빌드·실행 방법은 docs/docker.md

FROM node:22-alpine AS build
WORKDIR /app
# 의존성 레이어: lockfile이 바뀔 때만 다시 설치한다
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# 빌드 시점 기본값(선택). 보통은 비워 두고 컨테이너 실행 때 API_BASE_URL로 넣는다
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime
# config.js는 이미지 밖 값으로 시작 때 만든다. 비루트(uid 101)가 쓸 수 있는 디렉터리를 따로 둔다
USER root
RUN install -d -o 101 -g 0 -m 0775 /usr/share/nginx/runtime
USER 101
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --chmod=0755 docker/40-app-config.sh /docker-entrypoint.d/40-app-config.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080

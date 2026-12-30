/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type ProxyOptions } from 'vite'

// 같은 출처 요청이라 Origin을 지워 대상 서버의 CORS 검사를 받지 않게 한다
const proxyTo = (target: string): ProxyOptions => ({
  target,
  changeOrigin: true,
  configure: (proxy) => proxy.on('proxyReq', (request) => request.removeHeader('origin')),
})

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // 로그인 화면도 쓰는 큰 라이브러리를 앱 코드와 나눈다. 청크마다 500kB 경고 기준 아래로 두고,
        // 앱 코드만 바뀐 배포에서는 라이브러리 청크를 브라우저 캐시에서 그대로 쓴다.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'vendor-router', test: /[\\/]node_modules[\\/]react-router[\\/]/ },
            { name: 'vendor-ui', test: /[\\/]node_modules[\\/](@base-ui|@floating-ui)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    // 계정 서비스 local 프로필의 OAuth 리다이렉트 주소가 5173 기준이다.
    port: 5173,
    strictPort: true,
    // Refresh Token 쿠키(SameSite=Strict, Path=/api/v1/auth)가 실리도록 화면과 같은 출처의 /api를 각 서비스로 넘긴다
    // (3-2 문서 1-1 "요청 주소"). VITE_API_BASE_URL을 dev 주소(http://localhost:5173)로 둘 때 쓴다.
    // 로그인·회원·관리자는 계정(ACCOUNT_PROXY_TARGET), 알림은 NOTIFICATION_PROXY_TARGET, 나머지는 면접 backend(API_PROXY_TARGET).
    // 위에서부터 먼저 맞는 규칙을 쓰므로 /api를 맨 뒤에 둔다.
    proxy: {
      '^/api/v1/(auth|users|admin)(/|$)': proxyTo(process.env.ACCOUNT_PROXY_TARGET ?? 'http://localhost:8080'),
      '/api/v1/notifications': proxyTo(process.env.NOTIFICATION_PROXY_TARGET ?? 'http://localhost:8082'),
      '/api': proxyTo(process.env.API_PROXY_TARGET ?? 'http://localhost:8083'),
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // 기본값은 코어 수에 비례해, 개발 PC에 부하가 있으면 CPU를 다퉈 테스트가 대기 시간을 넘긴다 (AIS-75)
    maxWorkers: 3,
    // Playwright E2E(e2e/)는 vitest가 아닌 npm run test:e2e로 실행한다
    include: ['src/**/*.test.{ts,tsx}'],
  },
})

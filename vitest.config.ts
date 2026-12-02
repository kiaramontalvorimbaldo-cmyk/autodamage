import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    reporters: ['default', 'junit'],
    outputFile: { junit: 'junit-results/vitest.xml' },
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: [
            'src/components/**/*.{test,spec}.{ts,tsx}',
            'src/hooks/**/*.{test,spec}.{ts,tsx}',
            'src/lib/compressImage.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          exclude: [
            'node_modules/**',
            '.next/**',
            'tests/e2e/**',
            'src/components/**',
            'src/hooks/**',
            'src/lib/compressImage.test.ts',
          ],
        },
      },
    ],
    setupFiles: ['./tests/setup.ts'],
    // Variables de entorno de prueba (getEnv() valida al arrancar).
    env: {
      NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
      GEMINI_API_KEY: 'test-gemini-key',
      GEMINI_MODEL: 'gemini-test-model',
      AI_PROVIDER: 'mock',
      DAILY_AI_QUOTA_LIMIT: '200',
      AI_MAX_RPM: '10',
    },
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules/**', '.next/**', 'tests/e2e/**'],
    coverage: {
      provider: 'v8',
      reportOnFailure: true,
      reportsDirectory: 'coverage',
      reporter: ['text', 'json-summary', 'html'],
      include: ['src/domain/**', 'src/lib/**', 'src/application/**'],
      thresholds: {
        lines: 85,
        functions: 85,
        statements: 85,
        branches: 80,
        'src/domain/**': { lines: 90, functions: 90, branches: 90, statements: 90 },
      },
    },
  },
});

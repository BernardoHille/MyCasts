import { defineConfig, globalIgnores } from 'eslint/config'
import next from '@next/eslint-plugin-next'
import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'
export default defineConfig([
  globalIgnores([
    'public/sw.js',
    'artifacts/**',
    'test-results/**',
    'playwright-report/**',
    'coverage/**',
    'next-env.d.ts',
    '.next/**',
    '.next-demo/**',
    '.generated/**',
    '.local/**',
  ]),
  ...ts.configs.recommended,
  {
    files: ['src/**/*.{tsx,ts}'],
    plugins: { '@next/next': next, 'react-hooks': hooks },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs['core-web-vitals'].rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@next/next/no-img-element': 'off',
    },
  },
])

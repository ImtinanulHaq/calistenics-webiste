import ts from 'typescript-eslint'
import security from 'eslint-plugin-security'
export default [
  ...ts.configs.recommended,
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    plugins: { security },
    rules: { ...security.configs.recommended.rules, 'security/detect-object-injection': 'warn' },
  },
]

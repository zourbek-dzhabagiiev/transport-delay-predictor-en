import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import security from 'eslint-plugin-security'
import reactHooks from 'eslint-plugin-react-hooks'

/**
 * Линтер с упором на безопасность: eslint-plugin-security (небезопасные regex, eval, чтение
 * файлов по динамическому пути и т.п.) и запрет опасных API браузера (innerHTML, eval).
 */
export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'src/data/mock'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  security.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Используйте textContent или React. innerHTML открывает путь к XSS.' },
        { property: 'outerHTML', message: 'Используйте DOM API или React.' },
        { property: 'insertAdjacentHTML', message: 'Используйте DOM API или React.' },
      ],
      'no-restricted-syntax': ['error', { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'dangerouslySetInnerHTML запрещён (XSS).' }],
      // индексация объекта по ключу из union-типа безопасна; правило даёт много ложных срабатываний
      'security/detect-object-injection': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    // тесты безопасности читают исходники по путям, которые сами же и обходят
    rules: { 'security/detect-non-literal-fs-filename': 'off', 'no-script-url': 'off' },
  },
)

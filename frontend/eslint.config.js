import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import security from 'eslint-plugin-security'
import reactHooks from 'eslint-plugin-react-hooks'

/**
 * Security-focused linting: eslint-plugin-security (unsafe regex, eval, reading files by
 * dynamic path and so on) and a ban on dangerous browser APIs (innerHTML, eval).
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
        { property: 'innerHTML', message: 'Use textContent or React. innerHTML opens the way to XSS.' },
        { property: 'outerHTML', message: 'Use the DOM API or React.' },
        { property: 'insertAdjacentHTML', message: 'Use the DOM API or React.' },
      ],
      'no-restricted-syntax': ['error', { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'dangerouslySetInnerHTML is banned (XSS).' }],
      // indexing an object by a union-typed key is safe; the rule gives many false positives
      'security/detect-object-injection': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    // security tests read sources by paths they discover themselves
    rules: { 'security/detect-non-literal-fs-filename': 'off', 'no-script-url': 'off' },
  },
)

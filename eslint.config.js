import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'design/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];

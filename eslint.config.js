// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // React Compiler readiness rule. This project does not enable the React Compiler, and it relies on two
      // intentional patterns the rule flags: `useRef(new Animated.Value()).current` (the idiomatic RN Animated
      // pattern) and game worlds kept in refs that are rendered on every requestAnimationFrame tick.
      // Revisit if `experiments.reactCompiler` is turned on.
      'react-hooks/refs': 'off',
    },
  },
]);

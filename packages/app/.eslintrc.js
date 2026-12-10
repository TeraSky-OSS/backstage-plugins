module.exports = require('@backstage/cli/config/eslint-factory')(__dirname, {
  // UI is built with @backstage/ui (BUI); no direct Material UI. See MUI_TO_BUI_MIGRATION.md.
  restrictedImports: [
    '@material-ui/core',
    '@material-ui/icons',
    '@material-ui/lab',
  ],
  restrictedImportPatterns: ['@material-ui/*', '@mui/*'],
  overrides: [
    {
      // Dev-time CLI scripts (yarn translations:*): they log progress, load
      // the app's translation ref from source, and use the repo's TypeScript.
      files: ['scripts/**'],
      rules: {
        'no-console': 'off',
        'no-new-func': 'off',
        '@backstage/no-undeclared-imports': 'off',
      },
    },
    {
      // Right-to-left: mirroring the Material UI parts of the app (the
      // core-components sidebar, upstream MUI plugins) needs MUI v4's JSS
      // StylesProvider. MUI stays off-limits for rendering UI.
      files: [
        'src/modules/i18n/DirectionProvider.tsx',
        'src/modules/i18n/DirectionProvider.test.tsx',
      ],
      rules: {
        'no-restricted-imports': 'off',
        '@backstage/no-restricted-imports': 'off',
      },
    },
  ],
});

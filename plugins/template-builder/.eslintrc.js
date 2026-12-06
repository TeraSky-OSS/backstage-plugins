module.exports = require('@backstage/cli/config/eslint-factory')(__dirname, {
  // UI is built with @backstage/ui (BUI); no direct Material UI. See MUI_TO_BUI_MIGRATION.md.
  restrictedImports: ['@material-ui/core', '@material-ui/icons', '@material-ui/lab'],
  restrictedImportPatterns: ['@material-ui/*', '@mui/*'],
});

// Stands in for `@/common/global`, which pulls in the vscode API, so the git
// services can be bundled and exercised outside of VS Code.
module.exports = {
    i18n: (key) => String(key),
};

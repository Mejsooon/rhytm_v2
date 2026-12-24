const { defineConfig, globalIgnores } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([globalIgnores(["dist/*", ".expo/*"]), expo, { files: ["*.js"], languageOptions: { globals: { __dirname: "readonly", jest: "readonly" } } }]);

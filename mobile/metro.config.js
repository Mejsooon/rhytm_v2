const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, "../src");

config.watchFolders = [...(config.watchFolders ?? []), shared];

// Files shared with the web take their packages from this folder: on a build server the web has none installed, and
// here it could bring in a second React
config.resolver.resolveRequest = (context, name, platform) => {
  const isPackage = !/^(\.|\/|@\/|[a-z]:)/i.test(name);
  if (isPackage && context.originModulePath.startsWith(shared + path.sep)) {
    return context.resolveRequest({ ...context, originModulePath: path.join(__dirname, "package.json") }, name, platform);
  }
  return context.resolveRequest(context, name, platform);
};

module.exports = config;

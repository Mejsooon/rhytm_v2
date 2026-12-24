// google-services.json is a file variable of EAS, so that it stays out of the public repo. Without it the app builds,
// only Android gets no notifications.
module.exports = ({ config }) => (process.env.GOOGLE_SERVICES_JSON ? { ...config, android: { ...config.android, googleServicesFile: process.env.GOOGLE_SERVICES_JSON } } : config);

module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // CommonJS is explicit because this package uses type: module.
    // Reanimated 4 / Worklets: the plugin must be last.
    plugins: ['react-native-worklets/plugin'],
  };
};

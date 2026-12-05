module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Reanimated 4 / Worklets: the plugin must be last.
    // Without this file, 'worklet' code in the tab bar never transforms
    // and the app can crash / freeze on startup.
    plugins: ['react-native-worklets/plugin'],
  };
};

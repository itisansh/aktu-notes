module.exports = function (api) {
  api.cache(true);
  // CommonJS is explicit because this package uses type: module.
  // babel-preset-expo automatically injects react-native-worklets/plugin when installed.
  return {
    presets: ['babel-preset-expo'],
  };
};

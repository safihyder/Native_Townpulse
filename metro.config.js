const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const defaultConfig = getDefaultConfig(__dirname);

/**
 * Metro configuration
 * Optimized for stability: limited workers & excluded native build folders to prevent OOM
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native-metro-config').MetroConfig}
 */
const config = {
  maxWorkers: 2,
  resolver: {
    blockList: [
      /.*\/android\/build\/.*/,
      /.*ios\/.*/,
      /.*\.tmp\/.*/,
      /.*\.gradle\/.*/,
      /.*\.gradle-home\/.*/,
    ],
  },
  // Reduce transformer worker memory pressure
  transformer: {
    minifierConfig: {
      compress: {
        reduce_funcs: false,
      },
    },
  },
};

module.exports = mergeConfig(defaultConfig, config);

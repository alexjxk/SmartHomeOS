/**
 * SmartHomeOS Plugins Exports
 */

export { Plugin, BasePlugin, PluginConfig, PluginMetadata } from './PluginInterface.js';
export { PluginLoader } from './PluginLoader.js';

// Native plugins
export { EufyPlugin, EufyConfig } from './eufy/index.js';
export { TuyaPlugin, TuyaConfig } from './tuya/index.js';
export { MerossPlugin, MerossConfig } from './meross/index.js';
export { AlarmComPlugin, AlarmComConfig } from './alarm-com/index.js';
export { FireTVPlugin, FireTVConfig } from './fire-tv/index.js';
export { NestPlugin, NestConfig } from './nest/index.js';

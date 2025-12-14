/**
 * SmartHomeOS - Plugin Loader
 * 
 * Dynamically loads and manages plugins.
 */

import { Plugin, PluginConfig, PluginMetadata } from './PluginInterface.js';
import { EventBus } from '../core/events/EventBus.js';
import { Logger } from '../utils/Logger.js';

const logger = Logger.create('PluginLoader');

/**
 * Plugin loader manages all plugins in the system
 */
class PluginLoaderImpl {
    private plugins = new Map<string, Plugin>();
    private pluginConfigs = new Map<string, PluginConfig>();

    /**
     * Register a plugin class
     */
    async loadPlugin(PluginClass: new (config: PluginConfig) => Plugin, config: PluginConfig): Promise<void> {
        const plugin = new PluginClass(config);
        const { id, name } = plugin.metadata;

        if (this.plugins.has(id)) {
            throw new Error(`Plugin ${id} is already loaded`);
        }

        if (!config.enabled) {
            logger.info(`Plugin ${name} is disabled, skipping`);
            return;
        }

        try {
            await plugin.init();
            this.plugins.set(id, plugin);
            this.pluginConfigs.set(id, config);

            logger.info(`Loaded plugin: ${name} v${plugin.metadata.version}`);
            EventBus.emit('plugin.loaded', { pluginId: id });

            // Discover devices
            const devices = await plugin.discoverDevices();
            logger.info(`Plugin ${name} discovered ${devices.length} devices`);
        } catch (error) {
            logger.error(`Failed to load plugin ${name}`, error as Error);
            EventBus.emit('plugin.error', {
                pluginId: id,
                error: (error as Error).message
            });
            throw error;
        }
    }

    /**
     * Unload a plugin
     */
    async unloadPlugin(pluginId: string): Promise<void> {
        const plugin = this.plugins.get(pluginId);
        if (!plugin) {
            return;
        }

        try {
            await plugin.dispose();
            this.plugins.delete(pluginId);
            this.pluginConfigs.delete(pluginId);

            logger.info(`Unloaded plugin: ${plugin.metadata.name}`);
            EventBus.emit('plugin.unloaded', { pluginId });
        } catch (error) {
            logger.error(`Error unloading plugin ${pluginId}`, error as Error);
        }
    }

    /**
     * Get a plugin by ID
     */
    getPlugin(pluginId: string): Plugin | undefined {
        return this.plugins.get(pluginId);
    }

    /**
     * Get all loaded plugins
     */
    getAllPlugins(): Plugin[] {
        return Array.from(this.plugins.values());
    }

    /**
     * Get plugin metadata list
     */
    getPluginList(): PluginMetadata[] {
        return this.getAllPlugins().map(p => p.metadata);
    }

    /**
     * Refresh state for all plugins or a specific one
     */
    async refreshStates(pluginId?: string): Promise<void> {
        const plugins = pluginId
            ? [this.plugins.get(pluginId)].filter(Boolean) as Plugin[]
            : this.getAllPlugins();

        await Promise.all(
            plugins.map(async (plugin) => {
                if (plugin.refreshState) {
                    try {
                        await plugin.refreshState();
                    } catch (error) {
                        logger.error(`Error refreshing state for ${plugin.metadata.id}`, error as Error);
                    }
                }
            })
        );
    }

    /**
     * Shutdown all plugins
     */
    async shutdown(): Promise<void> {
        logger.info('Shutting down all plugins...');

        await Promise.all(
            Array.from(this.plugins.keys()).map(id => this.unloadPlugin(id))
        );
    }
}

// Singleton instance
export const PluginLoader = new PluginLoaderImpl();

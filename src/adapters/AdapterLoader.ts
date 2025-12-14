/**
 * SmartHomeOS - Adapter Loader
 * 
 * Manages ecosystem adapters.
 */

import { Adapter, AdapterConfig, AdapterMetadata } from './AdapterInterface.js';
import { EventBus } from '../core/events/EventBus.js';
import { Logger } from '../utils/Logger.js';

const logger = Logger.create('AdapterLoader');

/**
 * Adapter loader manages all ecosystem adapters
 */
class AdapterLoaderImpl {
    private adapters = new Map<string, Adapter>();

    /**
     * Load an adapter
     */
    async loadAdapter(AdapterClass: new (config: AdapterConfig) => Adapter, config: AdapterConfig): Promise<void> {
        const adapter = new AdapterClass(config);
        const { id, name, ecosystem } = adapter.metadata;

        if (this.adapters.has(id)) {
            throw new Error(`Adapter ${id} is already loaded`);
        }

        if (!config.enabled) {
            logger.info(`Adapter ${name} is disabled, skipping`);
            return;
        }

        try {
            await adapter.init();
            this.adapters.set(id, adapter);

            logger.info(`Loaded adapter: ${name} (${ecosystem})`);
            EventBus.emit('adapter.connected', { adapterId: id, ecosystem });
        } catch (error) {
            logger.error(`Failed to load adapter ${name}`, error as Error);
            EventBus.emit('adapter.error', {
                adapterId: id,
                error: (error as Error).message
            });
            throw error;
        }
    }

    /**
     * Unload an adapter
     */
    async unloadAdapter(adapterId: string): Promise<void> {
        const adapter = this.adapters.get(adapterId);
        if (!adapter) {
            return;
        }

        try {
            await adapter.dispose();
            this.adapters.delete(adapterId);

            logger.info(`Unloaded adapter: ${adapter.metadata.name}`);
            EventBus.emit('adapter.disconnected', {
                adapterId,
                ecosystem: adapter.metadata.ecosystem
            });
        } catch (error) {
            logger.error(`Error unloading adapter ${adapterId}`, error as Error);
        }
    }

    /**
     * Get an adapter by ID
     */
    getAdapter(adapterId: string): Adapter | undefined {
        return this.adapters.get(adapterId);
    }

    /**
     * Get all loaded adapters
     */
    getAllAdapters(): Adapter[] {
        return Array.from(this.adapters.values());
    }

    /**
     * Get adapter metadata list
     */
    getAdapterList(): AdapterMetadata[] {
        return this.getAllAdapters().map(a => a.metadata);
    }

    /**
     * Shutdown all adapters
     */
    async shutdown(): Promise<void> {
        logger.info('Shutting down all adapters...');

        await Promise.all(
            Array.from(this.adapters.keys()).map(id => this.unloadAdapter(id))
        );
    }
}

// Singleton instance
export const AdapterLoader = new AdapterLoaderImpl();

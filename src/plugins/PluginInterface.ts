/**
 * SmartHomeOS - Plugin Interface
 * 
 * Defines the contract for native device plugins.
 * Plugins are simple device drivers that discover and communicate with devices.
 */

import { Device, CreateDeviceParams } from '../core/device/Device.js';
import { CapabilityState } from '../core/capability/Capability.js';
import { EventBus } from '../core/events/EventBus.js';
import { DeviceRegistry } from '../core/device/DeviceRegistry.js';
import { Logger } from '../utils/Logger.js';

/**
 * Plugin configuration
 */
export interface PluginConfig {
    /** Enable/disable the plugin */
    enabled: boolean;

    /** Plugin-specific settings */
    settings: Record<string, unknown>;

    /** Credentials if needed - plugin-specific structure */
    credentials?: Record<string, string>;
}

/**
 * Plugin metadata
 */
export interface PluginMetadata {
    /** Unique plugin identifier */
    id: string;

    /** Human-readable name */
    name: string;

    /** Plugin version */
    version: string;

    /** Plugin author */
    author?: string;

    /** Plugin description */
    description?: string;

    /** Supported device types */
    deviceTypes?: string[];
}

/**
 * Plugin interface - the contract for all device plugins
 */
export interface Plugin {
    /** Plugin metadata */
    readonly metadata: PluginMetadata;

    /** Current configuration */
    config: PluginConfig;

    /**
     * Initialize the plugin
     */
    init(): Promise<void>;

    /**
     * Discover devices from this plugin
     */
    discoverDevices(): Promise<Device[]>;

    /**
     * Handle a state change request from the platform
     * @param deviceId Device to update
     * @param capability Capability to change
     * @param state New state value
     * @returns Whether the change was successful
     */
    handleStateChange(deviceId: string, capability: string, state: CapabilityState): Promise<boolean>;

    /**
     * Refresh device states
     */
    refreshState?(deviceId?: string): Promise<void>;

    /**
     * Cleanup and dispose
     */
    dispose(): Promise<void>;
}

/**
 * Base class for plugins providing common functionality
 */
export abstract class BasePlugin implements Plugin {
    abstract readonly metadata: PluginMetadata;
    config: PluginConfig;
    protected logger: Logger;
    protected devices = new Map<string, Device>();

    constructor(config: PluginConfig) {
        this.config = config;
        this.logger = Logger.create(this.constructor.name);
    }

    abstract init(): Promise<void>;
    abstract discoverDevices(): Promise<Device[]>;
    abstract handleStateChange(deviceId: string, capability: string, state: CapabilityState): Promise<boolean>;

    /**
     * Register a device with the platform
     */
    protected registerDevice(params: Omit<CreateDeviceParams, 'source' | 'pluginId'>): Device {
        const device = DeviceRegistry.register({
            ...params,
            source: 'native',
            pluginId: this.metadata.id,
        });

        this.devices.set(device.id, device);
        return device;
    }

    /**
     * Unregister a device
     */
    protected unregisterDevice(deviceId: string): void {
        DeviceRegistry.unregister(deviceId);
        this.devices.delete(deviceId);
    }

    /**
     * Update device state
     */
    protected updateState(deviceId: string, capability: string, state: CapabilityState): void {
        DeviceRegistry.setState(deviceId, capability, state);
    }

    /**
     * Emit a plugin event
     */
    protected emitEvent<T extends keyof import('../core/events/EventBus.js').EventTypes>(
        event: T,
        payload: import('../core/events/EventBus.js').EventTypes[T]
    ): void {
        EventBus.emit(event, payload);
    }

    /**
     * Get managed devices
     */
    protected getManagedDevices(): Device[] {
        return Array.from(this.devices.values());
    }

    async refreshState(deviceId?: string): Promise<void> {
        // Default implementation does nothing
        this.logger.debug(`Refresh state called for: ${deviceId ?? 'all devices'}`);
    }

    async dispose(): Promise<void> {
        // Unregister all devices
        for (const deviceId of this.devices.keys()) {
            this.unregisterDevice(deviceId);
        }
        this.logger.info('Plugin disposed');
    }
}

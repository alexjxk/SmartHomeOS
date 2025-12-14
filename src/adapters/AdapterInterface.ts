/**
 * SmartHomeOS - Adapter Interface
 * 
 * Defines the contract for ecosystem output adapters.
 * Adapters expose internal devices to external ecosystems (HomeKit, Alexa, Google).
 */

import { Device } from '../core/device/Device.js';
import { CapabilityType, CapabilityState } from '../core/capability/Capability.js';
import { EventBus } from '../core/events/EventBus.js';
import { DeviceRegistry } from '../core/device/DeviceRegistry.js';
import { Logger } from '../utils/Logger.js';

/**
 * Ecosystem types
 */
export type EcosystemType = 'homekit' | 'alexa' | 'googleHome';

/**
 * Adapter configuration
 */
export interface AdapterConfig {
    /** Enable/disable the adapter */
    enabled: boolean;

    /** Adapter-specific settings */
    settings: Record<string, unknown>;
}

/**
 * Command from external ecosystem
 */
export interface ExternalCommand {
    /** Device ID */
    deviceId: string;

    /** Capability to control */
    capability: string;

    /** Target state */
    targetState: CapabilityState;

    /** Command source */
    source: EcosystemType;
}

/**
 * Adapter metadata
 */
export interface AdapterMetadata {
    /** Unique adapter identifier */
    id: string;

    /** Human-readable name */
    name: string;

    /** Target ecosystem */
    ecosystem: EcosystemType;

    /** Adapter version */
    version: string;
}

/**
 * Capability mapping definition
 */
export interface CapabilityMapping {
    /** Internal capability type */
    capability: CapabilityType;

    /** Whether this mapping is supported */
    supported: boolean;

    /** Ecosystem-specific service/trait/interface name */
    ecosystemType: string;

    /** State transformer function */
    stateTransformer?: (state: CapabilityState) => unknown;

    /** Reverse state transformer */
    reverseTransformer?: (externalState: unknown) => CapabilityState;
}

/**
 * Adapter interface - the contract for ecosystem bridges
 */
export interface Adapter {
    /** Adapter metadata */
    readonly metadata: AdapterMetadata;

    /** Current configuration */
    config: AdapterConfig;

    /**
     * Initialize the adapter
     */
    init(): Promise<void>;

    /**
     * Check if a capability is supported by this ecosystem
     */
    supportsCapability(capability: CapabilityType): boolean;

    /**
     * Get capability mapping for the ecosystem
     */
    getCapabilityMapping(capability: CapabilityType): CapabilityMapping | undefined;

    /**
     * Expose a device to the ecosystem
     */
    exposeDevice(device: Device): Promise<void>;

    /**
     * Remove a device from the ecosystem
     */
    unexposeDevice(deviceId: string): Promise<void>;

    /**
     * Sync device state to ecosystem
     */
    syncState(device: Device): Promise<void>;

    /**
     * Handle command from ecosystem
     */
    handleExternalCommand(command: ExternalCommand): Promise<boolean>;

    /**
     * Cleanup and dispose
     */
    dispose(): Promise<void>;
}

/**
 * Base class for adapters providing common functionality
 */
export abstract class BaseAdapter implements Adapter {
    abstract readonly metadata: AdapterMetadata;
    config: AdapterConfig;
    protected logger: Logger;
    protected exposedDevices = new Map<string, Device>();
    protected capabilityMappings = new Map<CapabilityType, CapabilityMapping>();

    constructor(config: AdapterConfig) {
        this.config = config;
        this.logger = Logger.create(this.constructor.name);
    }

    abstract init(): Promise<void>;
    abstract exposeDevice(device: Device): Promise<void>;
    abstract unexposeDevice(deviceId: string): Promise<void>;
    abstract syncState(device: Device): Promise<void>;

    /**
     * Initialize capability mappings - override in subclass
     */
    protected abstract initializeCapabilityMappings(): void;

    supportsCapability(capability: CapabilityType): boolean {
        const mapping = this.capabilityMappings.get(capability);
        return mapping?.supported ?? false;
    }

    getCapabilityMapping(capability: CapabilityType): CapabilityMapping | undefined {
        return this.capabilityMappings.get(capability);
    }

    async handleExternalCommand(command: ExternalCommand): Promise<boolean> {
        const { deviceId, capability, targetState } = command;

        const device = DeviceRegistry.get(deviceId);
        if (!device) {
            this.logger.warn(`External command for unknown device: ${deviceId}`);
            return false;
        }

        // Update state through registry
        const success = DeviceRegistry.setState(deviceId, capability, targetState);

        if (success) {
            this.logger.debug(`External command applied: ${device.name}.${capability}`);
        }

        return success;
    }

    protected setupEventListeners(): void {
        // Listen for device state changes
        EventBus.on('device.state.changed', async (payload) => {
            const device = DeviceRegistry.get(payload.deviceId);
            if (device && this.exposedDevices.has(device.id)) {
                await this.syncState(device);
            }
        });

        // Listen for device registration
        EventBus.on('device.registered', async (payload) => {
            const device = DeviceRegistry.get(payload.deviceId);
            if (device && this.shouldExposeDevice(device)) {
                await this.exposeDevice(device);
            }
        });

        // Listen for device unregistration
        EventBus.on('device.unregistered', async (payload) => {
            if (this.exposedDevices.has(payload.deviceId)) {
                await this.unexposeDevice(payload.deviceId);
            }
        });
    }

    protected shouldExposeDevice(device: Device): boolean {
        const ecosystem = this.metadata.ecosystem;
        return device.exposure[ecosystem];
    }

    async dispose(): Promise<void> {
        // Unexpose all devices
        for (const deviceId of this.exposedDevices.keys()) {
            await this.unexposeDevice(deviceId);
        }
        this.logger.info('Adapter disposed');
    }
}

/**
 * SmartHomeOS - Device Registry
 * 
 * Single source of truth for all devices in the system.
 * Handles registration, deduplication, and state management.
 */

import { v4 as uuidv4 } from 'uuid';
import { Device, CreateDeviceParams, UpdateDeviceParams, DeviceFingerprint } from './Device.js';
import { Capability, CapabilityState, CapabilityType } from '../capability/Capability.js';
import { EventBus } from '../events/EventBus.js';
import { Logger } from '../../utils/Logger.js';

const logger = Logger.create('DeviceRegistry');

/**
 * Device query options
 */
export interface DeviceQuery {
    capability?: CapabilityType;
    source?: Device['source'];
    pluginId?: string;
    online?: boolean;
    exposed?: {
        homekit?: boolean;
        alexa?: boolean;
        googleHome?: boolean;
    };
}

/**
 * Device Registry - manages all devices in the system
 */
class DeviceRegistryImpl {
    private devices = new Map<string, Device>();
    private fingerprintIndex = new Map<string, string>(); // fingerprint hash -> device ID

    /**
     * Register a new device
     */
    register(params: CreateDeviceParams): Device {
        const fingerprint: DeviceFingerprint = {
            ...params.fingerprint,
            manufacturer: params.manufacturer,
            model: params.model,
        };

        // Check for duplicates
        const existingId = this.findByFingerprint(fingerprint);
        if (existingId) {
            logger.info(`Device already exists with fingerprint, merging: ${existingId}`);
            return this.mergeDevice(existingId, params);
        }

        const device: Device = {
            id: uuidv4(),
            name: params.name,
            manufacturer: params.manufacturer,
            model: params.model,
            firmware: params.firmware,
            capabilities: params.capabilities,
            state: this.initializeState(params.capabilities),
            streams: params.streams,
            fingerprint,
            source: params.source,
            pluginId: params.pluginId,
            online: true,
            exposure: {
                homekit: true,
                alexa: true,
                googleHome: true,
            },
            lastSeen: new Date(),
            metadata: params.metadata,
        };

        this.devices.set(device.id, device);
        this.indexFingerprint(fingerprint, device.id);

        logger.info(`Registered device: ${device.name} (${device.id})`);
        EventBus.emit('device.registered', { deviceId: device.id, pluginId: device.pluginId });

        return device;
    }

    /**
     * Unregister a device
     */
    unregister(deviceId: string): boolean {
        const device = this.devices.get(deviceId);
        if (!device) {
            return false;
        }

        this.devices.delete(deviceId);
        this.removeFromFingerprintIndex(deviceId);

        logger.info(`Unregistered device: ${device.name} (${deviceId})`);
        EventBus.emit('device.unregistered', { deviceId });

        return true;
    }

    /**
     * Get a device by ID
     */
    get(deviceId: string): Device | undefined {
        return this.devices.get(deviceId);
    }

    /**
     * Get all devices
     */
    getAll(): Device[] {
        return Array.from(this.devices.values());
    }

    /**
     * Query devices with filters
     */
    query(options: DeviceQuery): Device[] {
        return this.getAll().filter(device => {
            if (options.capability && !device.capabilities.some(c => c.type === options.capability)) {
                return false;
            }
            if (options.source && device.source !== options.source) {
                return false;
            }
            if (options.pluginId && device.pluginId !== options.pluginId) {
                return false;
            }
            if (options.online !== undefined && device.online !== options.online) {
                return false;
            }
            if (options.exposed) {
                if (options.exposed.homekit !== undefined && device.exposure.homekit !== options.exposed.homekit) {
                    return false;
                }
                if (options.exposed.alexa !== undefined && device.exposure.alexa !== options.exposed.alexa) {
                    return false;
                }
                if (options.exposed.googleHome !== undefined && device.exposure.googleHome !== options.exposed.googleHome) {
                    return false;
                }
            }
            return true;
        });
    }

    /**
     * Update a device
     */
    update(deviceId: string, updates: UpdateDeviceParams): Device | undefined {
        const device = this.devices.get(deviceId);
        if (!device) {
            return undefined;
        }

        const changes: string[] = [];

        if (updates.name !== undefined) {
            device.name = updates.name;
            changes.push('name');
        }
        if (updates.firmware !== undefined) {
            device.firmware = updates.firmware;
            changes.push('firmware');
        }
        if (updates.capabilities !== undefined) {
            device.capabilities = updates.capabilities;
            changes.push('capabilities');
        }
        if (updates.online !== undefined) {
            const wasOnline = device.online;
            device.online = updates.online;
            if (wasOnline !== updates.online) {
                EventBus.emit(updates.online ? 'device.online' : 'device.offline', { deviceId });
            }
            changes.push('online');
        }
        if (updates.exposure !== undefined) {
            device.exposure = { ...device.exposure, ...updates.exposure };
            changes.push('exposure');
        }
        if (updates.metadata !== undefined) {
            device.metadata = { ...device.metadata, ...updates.metadata };
            changes.push('metadata');
        }

        device.lastSeen = new Date();

        if (changes.length > 0) {
            EventBus.emit('device.updated', { deviceId, changes });
        }

        return device;
    }

    /**
     * Update device state
     */
    setState(deviceId: string, capability: string, newState: CapabilityState): boolean {
        const device = this.devices.get(deviceId);
        if (!device) {
            return false;
        }

        const previousState = device.state[capability];
        device.state[capability] = newState;
        device.lastSeen = new Date();

        EventBus.emit('device.state.changed', {
            deviceId,
            capability,
            previousState,
            newState,
        });

        return true;
    }

    /**
     * Get device state
     */
    getState(deviceId: string, capability?: string): Record<string, CapabilityState> | CapabilityState | undefined {
        const device = this.devices.get(deviceId);
        if (!device) {
            return undefined;
        }

        if (capability) {
            return device.state[capability];
        }

        return device.state;
    }

    /**
     * Find device by fingerprint
     */
    private findByFingerprint(fingerprint: DeviceFingerprint): string | undefined {
        const hash = this.hashFingerprint(fingerprint);
        return this.fingerprintIndex.get(hash);
    }

    /**
     * Index a fingerprint
     */
    private indexFingerprint(fingerprint: DeviceFingerprint, deviceId: string): void {
        const hashes = this.getAllFingerprintHashes(fingerprint);
        for (const hash of hashes) {
            this.fingerprintIndex.set(hash, deviceId);
        }
    }

    /**
     * Remove device from fingerprint index
     */
    private removeFromFingerprintIndex(deviceId: string): void {
        for (const [hash, id] of this.fingerprintIndex.entries()) {
            if (id === deviceId) {
                this.fingerprintIndex.delete(hash);
            }
        }
    }

    /**
     * Hash a fingerprint for lookup
     */
    private hashFingerprint(fingerprint: DeviceFingerprint): string {
        // Primary: MAC address
        if (fingerprint.macAddress) {
            return `mac:${fingerprint.macAddress.toLowerCase()}`;
        }
        // Secondary: Serial number
        if (fingerprint.serialNumber) {
            return `serial:${fingerprint.serialNumber}`;
        }
        // Tertiary: IP + manufacturer + model
        if (fingerprint.ipAddress) {
            return `ip:${fingerprint.ipAddress}:${fingerprint.manufacturer}:${fingerprint.model}`;
        }
        // Fallback: manufacturer + model only (may cause false positives)
        return `model:${fingerprint.manufacturer}:${fingerprint.model}`;
    }

    /**
     * Get all possible fingerprint hashes for a device
     */
    private getAllFingerprintHashes(fingerprint: DeviceFingerprint): string[] {
        const hashes: string[] = [];

        if (fingerprint.macAddress) {
            hashes.push(`mac:${fingerprint.macAddress.toLowerCase()}`);
        }
        if (fingerprint.serialNumber) {
            hashes.push(`serial:${fingerprint.serialNumber}`);
        }
        if (fingerprint.ipAddress) {
            hashes.push(`ip:${fingerprint.ipAddress}:${fingerprint.manufacturer}:${fingerprint.model}`);
        }

        return hashes;
    }

    /**
     * Merge a new device source into an existing device
     */
    private mergeDevice(existingId: string, params: CreateDeviceParams): Device {
        const existing = this.devices.get(existingId)!;

        // Merge capabilities (add new ones)
        const existingTypes = new Set(existing.capabilities.map(c => c.type));
        for (const cap of params.capabilities) {
            if (!existingTypes.has(cap.type)) {
                existing.capabilities.push(cap);
            }
        }

        // Merge streams
        if (params.streams) {
            const existingStreamIds = new Set(existing.streams?.map(s => s.id) ?? []);
            for (const stream of params.streams) {
                if (!existingStreamIds.has(stream.id)) {
                    existing.streams = existing.streams ?? [];
                    existing.streams.push(stream);
                }
            }
        }

        // Update fingerprint with additional info
        if (params.fingerprint.macAddress && !existing.fingerprint.macAddress) {
            existing.fingerprint.macAddress = params.fingerprint.macAddress;
            this.indexFingerprint(existing.fingerprint, existingId);
        }
        if (params.fingerprint.ipAddress && !existing.fingerprint.ipAddress) {
            existing.fingerprint.ipAddress = params.fingerprint.ipAddress;
            this.indexFingerprint(existing.fingerprint, existingId);
        }

        // Update metadata
        existing.metadata = { ...existing.metadata, ...params.metadata };
        existing.lastSeen = new Date();

        logger.info(`Merged device from ${params.source}: ${existing.name} (${existingId})`);
        EventBus.emit('device.updated', { deviceId: existingId, changes: ['merged'] });

        return existing;
    }

    /**
     * Initialize state object for capabilities
     */
    private initializeState(capabilities: Capability[]): Record<string, CapabilityState> {
        const state: Record<string, CapabilityState> = {};

        for (const cap of capabilities) {
            state[cap.type] = this.getDefaultState(cap.type);
        }

        return state;
    }

    /**
     * Get default state for a capability type
     */
    private getDefaultState(type: string): CapabilityState {
        const defaults: Record<string, CapabilityState> = {
            'switch': false,
            'outlet': false,
            'light.onoff': false,
            'light.brightness': 0,
            'light.color': { hue: 0, saturation: 0, brightness: 0 },
            'light.colorTemperature': 4000,
            'fan': false,
            'fan.speed': 0,
            'lock': 'locked',
            'garage.door': 'closed',
            'motion': false,
            'contact': false,
            'doorbell': { pressed: false },
            'battery': 100,
            'thermostat': {
                currentTemperature: 20,
                targetTemperature: 20,
                mode: 'auto',
            },
            'alarm.panel': 'disarmed',
            'media.player': { state: 'idle' },
        };

        return defaults[type] ?? null;
    }

    /**
     * Get device count
     */
    get count(): number {
        return this.devices.size;
    }

    /**
     * Clear all devices (for testing)
     */
    clear(): void {
        this.devices.clear();
        this.fingerprintIndex.clear();
    }
}

// Singleton instance
export const DeviceRegistry = new DeviceRegistryImpl();

// Export for testing
export { DeviceRegistryImpl };

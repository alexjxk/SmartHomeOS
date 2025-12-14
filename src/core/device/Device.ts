/**
 * SmartHomeOS - Core Device Types
 * 
 * Universal device model that serves as the single source of truth.
 * All plugins, adapters, and integrations work with these types.
 */

import { Capability, CapabilityState } from '../capability/Capability.js';
import { VideoStream } from '../../video/VideoStream.js';

/**
 * Device source indicates where the device was discovered from
 */
export type DeviceSource = 'native' | 'homebridge' | 'home-assistant';

/**
 * Device fingerprint for deduplication
 */
export interface DeviceFingerprint {
    macAddress?: string;
    ipAddress?: string;
    serialNumber?: string;
    manufacturer: string;
    model: string;
}

/**
 * Ecosystem exposure configuration
 */
export interface EcosystemExposure {
    homekit: boolean;
    alexa: boolean;
    googleHome: boolean;
}

/**
 * Core Device interface - the universal device model
 */
export interface Device {
    /** Unique identifier for this device */
    id: string;

    /** Human-readable name */
    name: string;

    /** Device manufacturer */
    manufacturer: string;

    /** Device model identifier */
    model: string;

    /** Firmware version if available */
    firmware?: string;

    /** List of capabilities this device supports */
    capabilities: Capability[];

    /** Current state for each capability */
    state: Record<string, CapabilityState>;

    /** Video streams for camera devices */
    streams?: VideoStream[];

    /** Device fingerprint for deduplication */
    fingerprint: DeviceFingerprint;

    /** Source of this device */
    source: DeviceSource;

    /** Plugin ID that manages this device */
    pluginId: string;

    /** Whether the device is currently reachable */
    online: boolean;

    /** Ecosystem exposure settings */
    exposure: EcosystemExposure;

    /** Last time the device was seen */
    lastSeen: Date;

    /** Additional metadata */
    metadata?: Record<string, unknown>;
}

/**
 * Device creation parameters (without generated fields)
 */
export interface CreateDeviceParams {
    name: string;
    manufacturer: string;
    model: string;
    firmware?: string;
    capabilities: Capability[];
    fingerprint: Omit<DeviceFingerprint, 'manufacturer' | 'model'>;
    source: DeviceSource;
    pluginId: string;
    streams?: VideoStream[];
    metadata?: Record<string, unknown>;
}

/**
 * Device update parameters
 */
export interface UpdateDeviceParams {
    name?: string;
    firmware?: string;
    capabilities?: Capability[];
    online?: boolean;
    exposure?: Partial<EcosystemExposure>;
    metadata?: Record<string, unknown>;
}

/**
 * Device state change event
 */
export interface DeviceStateChange {
    deviceId: string;
    capability: string;
    previousState: CapabilityState;
    newState: CapabilityState;
    timestamp: Date;
}

/**
 * SmartHomeOS Core Exports
 */

// Device
export { Device, DeviceFingerprint, DeviceSource, EcosystemExposure } from './device/Device.js';
export type { CreateDeviceParams, UpdateDeviceParams, DeviceStateChange } from './device/Device.js';
export { DeviceRegistry } from './device/DeviceRegistry.js';
export type { DeviceQuery } from './device/DeviceRegistry.js';

// Capability
export {
    Capability,
    CapabilityType,
    CapabilityState,
    CapabilityStateTypes,
    createCapability,
    hasCapability,
    getCapabilitiesByCategory,
} from './capability/Capability.js';

// Events
export {
    EventBus,
    EventTypes,
    EventName,
    EventPayload,
    EventHandler,
} from './events/EventBus.js';

// State
export { StateManager } from './state/StateManager.js';
export type { StateChangeRequest } from './state/StateManager.js';

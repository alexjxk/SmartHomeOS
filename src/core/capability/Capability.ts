/**
 * SmartHomeOS - Capability System
 * 
 * Ecosystem-agnostic capability definitions.
 * Capabilities describe WHAT a device can do, not HOW it's exposed.
 */

/**
 * Base capability types
 */
export type CapabilityType =
    // Power & Switching
    | 'switch'
    | 'outlet'

    // Lighting
    | 'light.onoff'
    | 'light.brightness'
    | 'light.color'
    | 'light.colorTemperature'

    // Climate
    | 'thermostat'
    | 'thermostat.heating'
    | 'thermostat.cooling'
    | 'fan'
    | 'fan.speed'

    // Security
    | 'lock'
    | 'garage.door'
    | 'alarm.panel'
    | 'alarm.zone'

    // Sensors
    | 'motion'
    | 'contact'
    | 'occupancy'
    | 'leak'
    | 'smoke'
    | 'carbonMonoxide'
    | 'airQuality'
    | 'temperature'
    | 'humidity'
    | 'light.sensor'

    // Camera & Doorbell
    | 'camera.video'
    | 'camera.audio'
    | 'camera.microphone'
    | 'camera.speaker'
    | 'doorbell'
    | 'doorbell.chime'

    // Media
    | 'media.player'
    | 'media.speaker'
    | 'media.input'

    // Battery
    | 'battery'
    | 'battery.charging'

    // Custom
    | 'custom';

/**
 * Capability definition with metadata
 */
export interface Capability {
    /** Capability type identifier */
    type: CapabilityType;

    /** Human-readable name override */
    name?: string;

    /** Whether this capability is read-only */
    readonly?: boolean;

    /** Valid value range for numeric capabilities */
    range?: {
        min: number;
        max: number;
        step?: number;
    };

    /** Valid values for enum capabilities */
    validValues?: string[];

    /** Unit of measurement */
    unit?: string;

    /** Custom capability type name (when type is 'custom') */
    customType?: string;
}

/**
 * State value types for different capabilities
 */
export interface CapabilityStateTypes {
    // Power & Switching
    'switch': boolean;
    'outlet': boolean;

    // Lighting
    'light.onoff': boolean;
    'light.brightness': number; // 0-100
    'light.color': { hue: number; saturation: number; brightness: number };
    'light.colorTemperature': number; // Kelvin

    // Climate
    'thermostat': {
        currentTemperature: number;
        targetTemperature: number;
        mode: 'off' | 'heat' | 'cool' | 'auto';
        humidity?: number;
    };
    'thermostat.heating': boolean;
    'thermostat.cooling': boolean;
    'fan': boolean;
    'fan.speed': number; // 0-100

    // Security
    'lock': 'locked' | 'unlocked' | 'jammed';
    'garage.door': 'open' | 'closed' | 'opening' | 'closing' | 'stopped';
    'alarm.panel': 'disarmed' | 'arming' | 'armed_home' | 'armed_away' | 'triggered';
    'alarm.zone': { triggered: boolean; bypassed: boolean };

    // Sensors
    'motion': boolean;
    'contact': boolean; // true = open, false = closed
    'occupancy': boolean;
    'leak': boolean;
    'smoke': boolean;
    'carbonMonoxide': boolean;
    'airQuality': number; // AQI
    'temperature': number;
    'humidity': number; // 0-100
    'light.sensor': number; // lux

    // Camera & Doorbell
    'camera.video': { streaming: boolean; recording: boolean };
    'camera.audio': boolean;
    'camera.microphone': boolean;
    'camera.speaker': boolean;
    'doorbell': { pressed: boolean; lastPress?: Date };
    'doorbell.chime': boolean;

    // Media
    'media.player': {
        state: 'playing' | 'paused' | 'stopped' | 'idle';
        volume?: number;
        muted?: boolean;
        mediaTitle?: string;
        mediaArtist?: string;
        app?: string;
    };
    'media.speaker': { volume: number; muted: boolean };
    'media.input': string;

    // Battery
    'battery': number; // 0-100
    'battery.charging': boolean;

    // Custom
    'custom': unknown;
}

/**
 * Generic capability state
 */
export type CapabilityState = CapabilityStateTypes[keyof CapabilityStateTypes];

/**
 * Get the state type for a specific capability
 */
export type StateForCapability<T extends CapabilityType> =
    T extends keyof CapabilityStateTypes ? CapabilityStateTypes[T] : unknown;

/**
 * Helper to create a capability definition
 */
export function createCapability(
    type: CapabilityType,
    options?: Partial<Omit<Capability, 'type'>>
): Capability {
    return {
        type,
        ...options,
    };
}

/**
 * Check if a device has a specific capability
 */
export function hasCapability(
    capabilities: Capability[],
    type: CapabilityType
): boolean {
    return capabilities.some(c => c.type === type);
}

/**
 * Get all capabilities of a certain category
 */
export function getCapabilitiesByCategory(
    capabilities: Capability[],
    category: string
): Capability[] {
    return capabilities.filter(c => c.type.startsWith(category));
}

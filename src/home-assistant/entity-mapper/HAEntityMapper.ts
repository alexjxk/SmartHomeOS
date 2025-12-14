/**
 * SmartHomeOS - Home Assistant Entity Mapper
 * 
 * Converts Home Assistant entities to internal devices.
 */

import { HACore, HAEntity, HAStateChange } from '../core-runner/HACore.js';
import { DeviceRegistry } from '../../core/device/DeviceRegistry.js';
import { Device, CreateDeviceParams } from '../../core/device/Device.js';
import { Capability, createCapability, CapabilityType } from '../../core/capability/Capability.js';
import { EventBus } from '../../core/events/EventBus.js';
import { Logger } from '../../utils/Logger.js';

const logger = Logger.create('HAEntityMapper');

/**
 * Domain to capability mapping
 */
const DOMAIN_CAPABILITY_MAP: Record<string, CapabilityType[]> = {
    'light': ['light.onoff', 'light.brightness'],
    'switch': ['switch'],
    'binary_sensor': ['motion'], // Default, refined by device_class
    'sensor': ['temperature'], // Default, refined by device_class
    'climate': ['thermostat'],
    'lock': ['lock'],
    'cover': ['garage.door'], // Refined by device_class
    'fan': ['fan'],
    'media_player': ['media.player'],
    'alarm_control_panel': ['alarm.panel'],
    'camera': ['camera.video'],
};

/**
 * Binary sensor device class to capability mapping
 */
const BINARY_SENSOR_CLASS_MAP: Record<string, CapabilityType> = {
    'motion': 'motion',
    'occupancy': 'occupancy',
    'door': 'contact',
    'window': 'contact',
    'garage_door': 'garage.door',
    'opening': 'contact',
    'smoke': 'smoke',
    'carbon_monoxide': 'carbonMonoxide',
    'moisture': 'leak',
    'battery': 'battery',
};

/**
 * Sensor device class to capability mapping
 */
const SENSOR_CLASS_MAP: Record<string, CapabilityType> = {
    'temperature': 'temperature',
    'humidity': 'humidity',
    'battery': 'battery',
    'illuminance': 'light.sensor',
};

/**
 * Home Assistant Entity Mapper
 */
class HAEntityMapperImpl {
    private entityToDeviceMap = new Map<string, string>(); // entity_id -> device_id
    private deviceToEntitiesMap = new Map<string, Set<string>>(); // device_id -> entity_ids

    constructor() {
        this.setupEventListeners();
    }

    private setupEventListeners(): void {
        HACore.on('states_loaded', (entities: HAEntity[]) => {
            this.processEntities(entities);
        });

        HACore.on('state_changed', (change: HAStateChange) => {
            this.handleStateChange(change);
        });
    }

    /**
     * Process all entities from Home Assistant
     */
    processEntities(entities: HAEntity[]): void {
        logger.info(`Processing ${entities.length} Home Assistant entities`);

        // Group entities by HA device ID if available
        const deviceGroups = this.groupEntitiesByDevice(entities);

        for (const [haDeviceId, groupedEntities] of deviceGroups) {
            this.createDeviceFromEntities(haDeviceId, groupedEntities);
        }

        logger.info(`Created ${this.entityToDeviceMap.size} device mappings`);
    }

    /**
     * Group entities by their Home Assistant device
     */
    private groupEntitiesByDevice(entities: HAEntity[]): Map<string, HAEntity[]> {
        const groups = new Map<string, HAEntity[]>();

        for (const entity of entities) {
            // Try to get device_id from attributes
            const haDeviceId = entity.attributes.device_id as string ?? entity.entity_id;

            if (!groups.has(haDeviceId)) {
                groups.set(haDeviceId, []);
            }
            groups.get(haDeviceId)!.push(entity);
        }

        return groups;
    }

    /**
     * Create an internal device from HA entities
     */
    private createDeviceFromEntities(haDeviceId: string, entities: HAEntity[]): void {
        if (entities.length === 0) return;

        // Get device info from first entity
        const primaryEntity = entities[0];
        const capabilities = this.extractCapabilities(entities);

        if (capabilities.length === 0) {
            return; // Skip entities we can't map
        }

        const deviceParams: CreateDeviceParams = {
            name: primaryEntity.attributes.friendly_name as string ?? primaryEntity.entity_id,
            manufacturer: primaryEntity.attributes.manufacturer as string ?? 'Home Assistant',
            model: primaryEntity.attributes.model as string ?? 'Unknown',
            capabilities,
            fingerprint: {
                serialNumber: haDeviceId,
                macAddress: primaryEntity.attributes.mac as string,
                ipAddress: primaryEntity.attributes.ip_address as string,
            },
            source: 'home-assistant',
            pluginId: 'home-assistant',
            metadata: {
                haDeviceId,
                entityIds: entities.map(e => e.entity_id),
            },
        };

        const device = DeviceRegistry.register(deviceParams);

        // Map all entities to this device
        for (const entity of entities) {
            this.entityToDeviceMap.set(entity.entity_id, device.id);
        }
        this.deviceToEntitiesMap.set(device.id, new Set(entities.map(e => e.entity_id)));

        // Set initial state
        this.syncDeviceState(device.id, entities);
    }

    /**
     * Extract capabilities from entities
     */
    private extractCapabilities(entities: HAEntity[]): Capability[] {
        const capabilities: Capability[] = [];
        const addedTypes = new Set<CapabilityType>();

        for (const entity of entities) {
            const domain = entity.entity_id.split('.')[0];
            const deviceClass = entity.attributes.device_class as string | undefined;

            const capTypes = this.getCapabilitiesForEntity(domain, deviceClass, entity);

            for (const type of capTypes) {
                if (!addedTypes.has(type)) {
                    capabilities.push(createCapability(type));
                    addedTypes.add(type);
                }
            }
        }

        return capabilities;
    }

    /**
     * Get capabilities for an entity based on domain and device class
     */
    private getCapabilitiesForEntity(
        domain: string,
        deviceClass: string | undefined,
        entity: HAEntity
    ): CapabilityType[] {
        // Check device class specific mappings first
        if (domain === 'binary_sensor' && deviceClass && BINARY_SENSOR_CLASS_MAP[deviceClass]) {
            return [BINARY_SENSOR_CLASS_MAP[deviceClass]];
        }

        if (domain === 'sensor' && deviceClass && SENSOR_CLASS_MAP[deviceClass]) {
            return [SENSOR_CLASS_MAP[deviceClass]];
        }

        // Check for color support in lights
        if (domain === 'light') {
            const caps: CapabilityType[] = ['light.onoff'];

            const supportedFeatures = entity.attributes.supported_features as number ?? 0;
            const colorModes = entity.attributes.supported_color_modes as string[] ?? [];

            if (supportedFeatures & 1 || colorModes.includes('brightness')) {
                caps.push('light.brightness');
            }

            if (colorModes.some(m => ['rgb', 'rgbw', 'hs', 'xy'].includes(m))) {
                caps.push('light.color');
            }

            if (colorModes.includes('color_temp')) {
                caps.push('light.colorTemperature');
            }

            return caps;
        }

        // Check for cover (garage door, etc.)
        if (domain === 'cover') {
            if (deviceClass === 'garage') {
                return ['garage.door'];
            }
            return ['switch']; // Generic cover mapped to switch
        }

        // Default domain mapping
        return DOMAIN_CAPABILITY_MAP[domain] ?? [];
    }

    /**
     * Handle state change from Home Assistant
     */
    private handleStateChange(change: HAStateChange): void {
        const deviceId = this.entityToDeviceMap.get(change.entity_id);
        if (!deviceId) return;

        const entity = change.new_state;
        if (!entity) return;

        const domain = entity.entity_id.split('.')[0];
        const deviceClass = entity.attributes.device_class as string | undefined;

        // Map state to capability state
        const stateUpdates = this.mapEntityStateToCapabilities(domain, deviceClass, entity);

        for (const [capability, state] of Object.entries(stateUpdates)) {
            DeviceRegistry.setState(deviceId, capability, state);
        }
    }

    /**
     * Sync device state from entities
     */
    private syncDeviceState(deviceId: string, entities: HAEntity[]): void {
        for (const entity of entities) {
            const domain = entity.entity_id.split('.')[0];
            const deviceClass = entity.attributes.device_class as string | undefined;

            const stateUpdates = this.mapEntityStateToCapabilities(domain, deviceClass, entity);

            for (const [capability, state] of Object.entries(stateUpdates)) {
                DeviceRegistry.setState(deviceId, capability, state);
            }
        }
    }

    /**
     * Map entity state to capability states
     */
    private mapEntityStateToCapabilities(
        domain: string,
        deviceClass: string | undefined,
        entity: HAEntity
    ): Record<string, unknown> {
        const updates: Record<string, unknown> = {};

        switch (domain) {
            case 'light':
                updates['light.onoff'] = entity.state === 'on';
                if (entity.attributes.brightness !== undefined) {
                    updates['light.brightness'] = Math.round((entity.attributes.brightness as number) / 255 * 100);
                }
                break;

            case 'switch':
                updates['switch'] = entity.state === 'on';
                break;

            case 'binary_sensor':
                const capType = BINARY_SENSOR_CLASS_MAP[deviceClass ?? 'motion'] ?? 'motion';
                updates[capType] = entity.state === 'on';
                break;

            case 'sensor':
                const sensorCap = SENSOR_CLASS_MAP[deviceClass ?? ''] ?? 'temperature';
                updates[sensorCap] = parseFloat(entity.state) || 0;
                break;

            case 'climate':
                updates['thermostat'] = {
                    currentTemperature: entity.attributes.current_temperature,
                    targetTemperature: entity.attributes.temperature,
                    mode: entity.attributes.hvac_mode,
                    humidity: entity.attributes.current_humidity,
                };
                break;

            case 'lock':
                updates['lock'] = entity.state === 'locked' ? 'locked' : 'unlocked';
                break;

            case 'cover':
                if (deviceClass === 'garage') {
                    updates['garage.door'] = entity.state;
                }
                break;

            case 'alarm_control_panel':
                const stateMap: Record<string, string> = {
                    'disarmed': 'disarmed',
                    'armed_home': 'armed_home',
                    'armed_away': 'armed_away',
                    'triggered': 'triggered',
                };
                updates['alarm.panel'] = stateMap[entity.state] ?? 'disarmed';
                break;

            case 'media_player':
                updates['media.player'] = {
                    state: entity.state,
                    volume: entity.attributes.volume_level,
                    muted: entity.attributes.is_volume_muted,
                    mediaTitle: entity.attributes.media_title,
                    app: entity.attributes.app_name,
                };
                break;
        }

        return updates;
    }

    /**
     * Send state change to Home Assistant
     */
    async sendStateChange(deviceId: string, capability: string, state: unknown): Promise<void> {
        const entityIds = this.deviceToEntitiesMap.get(deviceId);
        if (!entityIds) return;

        for (const entityId of entityIds) {
            const domain = entityId.split('.')[0];

            const serviceCall = this.mapCapabilityToService(domain, capability, state);
            if (serviceCall) {
                await HACore.callService(serviceCall.domain, serviceCall.service, {
                    entity_id: entityId,
                    ...serviceCall.data,
                });
            }
        }
    }

    private mapCapabilityToService(
        domain: string,
        capability: string,
        state: unknown
    ): { domain: string; service: string; data?: Record<string, unknown> } | null {
        switch (domain) {
            case 'light':
                if (capability === 'light.onoff') {
                    return { domain: 'light', service: state ? 'turn_on' : 'turn_off' };
                }
                if (capability === 'light.brightness') {
                    return {
                        domain: 'light',
                        service: 'turn_on',
                        data: { brightness_pct: state }
                    };
                }
                break;

            case 'switch':
                return { domain: 'switch', service: state ? 'turn_on' : 'turn_off' };

            case 'lock':
                return { domain: 'lock', service: state === 'locked' ? 'lock' : 'unlock' };

            case 'cover':
                if (capability === 'garage.door') {
                    return {
                        domain: 'cover',
                        service: state === 'open' ? 'open_cover' : 'close_cover'
                    };
                }
                break;
        }

        return null;
    }
}

// Singleton instance
export const HAEntityMapper = new HAEntityMapperImpl();

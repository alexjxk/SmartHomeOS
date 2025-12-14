/**
 * SmartHomeOS - Homebridge API Emulator
 * 
 * Provides a compatibility layer for standard Homebridge plugins.
 * Plugins are loaded but their HAP services are intercepted and
 * converted to internal capabilities instead of exposing to HomeKit.
 */

import { EventEmitter } from 'events';
import { Device, CreateDeviceParams } from '../../core/device/Device.js';
import { Capability, createCapability, CapabilityType } from '../../core/capability/Capability.js';
import { DeviceRegistry } from '../../core/device/DeviceRegistry.js';
import { EventBus } from '../../core/events/EventBus.js';
import { Logger } from '../../utils/Logger.js';

const logger = Logger.create('HomebridgeEmulator');

/**
 * Homebridge plugin types
 */
export interface AccessoryPlugin {
    new(log: HomebridgeLog, config: unknown, api: HomebridgeAPI): AccessoryInstance;
}

export interface DynamicPlatformPlugin {
    new(log: HomebridgeLog, config: unknown, api: HomebridgeAPI): PlatformInstance;
}

export interface AccessoryInstance {
    getServices(): HAPService[];
}

export interface PlatformInstance {
    configureAccessory?(accessory: PlatformAccessory): void;
    discoverDevices?(): void | Promise<void>;
}

export interface PlatformAccessory {
    UUID: string;
    displayName: string;
    context: Record<string, unknown>;
    services: HAPService[];
    getService(service: typeof HAPService | string): HAPService | undefined;
    addService(service: typeof HAPService | HAPService, ...args: unknown[]): HAPService;
    removeService(service: HAPService): void;
}

/**
 * Mock HAP Service for intercepting plugin definitions
 */
export class HAPService extends EventEmitter {
    UUID: string;
    displayName: string;
    characteristics: Map<string, HAPCharacteristic> = new Map();
    serviceType: string;

    constructor(displayName: string, UUID: string) {
        super();
        this.displayName = displayName;
        this.UUID = UUID;
        this.serviceType = UUID;
    }

    getCharacteristic(characteristic: typeof HAPCharacteristic | string): HAPCharacteristic {
        const name = typeof characteristic === 'string' ? characteristic : characteristic.name;

        if (!this.characteristics.has(name)) {
            const char = new HAPCharacteristic(name, '');
            this.characteristics.set(name, char);
        }

        return this.characteristics.get(name)!;
    }

    setCharacteristic(characteristic: typeof HAPCharacteristic | string, value: unknown): this {
        this.getCharacteristic(characteristic).setValue(value);
        return this;
    }

    addCharacteristic(characteristic: typeof HAPCharacteristic): HAPCharacteristic {
        const char = new HAPCharacteristic(characteristic.name, '');
        this.characteristics.set(characteristic.name, char);
        return char;
    }

    getServiceType(): string {
        return this.serviceType;
    }
}

/**
 * Mock HAP Characteristic for intercepting plugin definitions
 */
export class HAPCharacteristic extends EventEmitter {
    static Name = 'Name';
    static On = 'On';
    static Brightness = 'Brightness';
    static Hue = 'Hue';
    static Saturation = 'Saturation';
    static CurrentTemperature = 'CurrentTemperature';
    static TargetTemperature = 'TargetTemperature';
    static MotionDetected = 'MotionDetected';
    static ContactSensorState = 'ContactSensorState';
    static LockCurrentState = 'LockCurrentState';
    static LockTargetState = 'LockTargetState';
    static CurrentDoorState = 'CurrentDoorState';
    static TargetDoorState = 'TargetDoorState';
    static BatteryLevel = 'BatteryLevel';
    static ProgrammableSwitchEvent = 'ProgrammableSwitchEvent';

    name: string;
    UUID: string;
    value: unknown = null;
    private getHandler?: () => unknown | Promise<unknown>;
    private setHandler?: (value: unknown) => void | Promise<void>;

    constructor(name: string, UUID: string) {
        super();
        this.name = name;
        this.UUID = UUID;
    }

    setValue(value: unknown): this {
        this.value = value;
        this.emit('change', value);
        return this;
    }

    getValue(): unknown {
        return this.value;
    }

    updateValue(value: unknown): this {
        this.value = value;
        this.emit('change', value);
        return this;
    }

    onGet(handler: () => unknown | Promise<unknown>): this {
        this.getHandler = handler;
        return this;
    }

    onSet(handler: (value: unknown) => void | Promise<void>): this {
        this.setHandler = handler;
        return this;
    }

    async handleGet(): Promise<unknown> {
        if (this.getHandler) {
            return this.getHandler();
        }
        return this.value;
    }

    async handleSet(value: unknown): Promise<void> {
        this.value = value;
        if (this.setHandler) {
            await this.setHandler(value);
        }
    }
}

/**
 * Mock HAP Service types
 */
export const HAPServiceTypes = {
    Lightbulb: class extends HAPService {
        static UUID = '00000043-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Lightbulb.UUID); }
    },
    Switch: class extends HAPService {
        static UUID = '00000049-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Switch.UUID); }
    },
    Outlet: class extends HAPService {
        static UUID = '00000047-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Outlet.UUID); }
    },
    GarageDoorOpener: class extends HAPService {
        static UUID = '00000041-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.GarageDoorOpener.UUID); }
    },
    LockMechanism: class extends HAPService {
        static UUID = '00000045-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.LockMechanism.UUID); }
    },
    MotionSensor: class extends HAPService {
        static UUID = '00000085-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.MotionSensor.UUID); }
    },
    ContactSensor: class extends HAPService {
        static UUID = '00000080-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.ContactSensor.UUID); }
    },
    Thermostat: class extends HAPService {
        static UUID = '0000004A-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Thermostat.UUID); }
    },
    Doorbell: class extends HAPService {
        static UUID = '00000121-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Doorbell.UUID); }
    },
    Battery: class extends HAPService {
        static UUID = '00000096-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Battery.UUID); }
    },
    Fan: class extends HAPService {
        static UUID = '00000040-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.Fan.UUID); }
    },
    AccessoryInformation: class extends HAPService {
        static UUID = '0000003E-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.AccessoryInformation.UUID); }
    },
    CameraRTPStreamManagement: class extends HAPService {
        static UUID = '00000110-0000-1000-8000-0026BB765291';
        constructor(displayName: string) { super(displayName, HAPServiceTypes.CameraRTPStreamManagement.UUID); }
    },
};

/**
 * Homebridge logging interface
 */
export interface HomebridgeLog {
    (message: string, ...parameters: unknown[]): void;
    info(message: string, ...parameters: unknown[]): void;
    warn(message: string, ...parameters: unknown[]): void;
    error(message: string, ...parameters: unknown[]): void;
    debug(message: string, ...parameters: unknown[]): void;
}

/**
 * Homebridge API interface
 */
export interface HomebridgeAPI {
    hap: {
        Service: typeof HAPServiceTypes;
        Characteristic: typeof HAPCharacteristic;
        uuid: {
            generate(data: string): string;
        };
    };
    platformAccessory: typeof PlatformAccessoryImpl;
    registerAccessory(pluginId: string, accessoryName: string, constructor: AccessoryPlugin): void;
    registerPlatform(pluginId: string, platformName: string, constructor: DynamicPlatformPlugin): void;
    on(event: string, listener: (...args: unknown[]) => void): void;
    emit(event: string, ...args: unknown[]): void;
    updatePlatformAccessories(accessories: PlatformAccessory[]): void;
    registerPlatformAccessories(pluginId: string, platformName: string, accessories: PlatformAccessory[]): void;
    unregisterPlatformAccessories(pluginId: string, platformName: string, accessories: PlatformAccessory[]): void;
}

/**
 * Platform accessory implementation
 */
class PlatformAccessoryImpl implements PlatformAccessory {
    UUID: string;
    displayName: string;
    context: Record<string, unknown> = {};
    services: HAPService[] = [];

    constructor(displayName: string, uuid: string) {
        this.displayName = displayName;
        this.UUID = uuid;
    }

    getService(service: typeof HAPService | string): HAPService | undefined {
        const uuid = typeof service === 'string' ? service : (service as typeof HAPServiceTypes.Lightbulb).UUID;
        return this.services.find(s => s.UUID === uuid);
    }

    addService(service: typeof HAPService | HAPService, displayName?: string): HAPService {
        if (service instanceof HAPService) {
            this.services.push(service);
            return service;
        }

        const ServiceClass = service as typeof HAPServiceTypes.Lightbulb;
        const newService = new ServiceClass(displayName ?? this.displayName);
        this.services.push(newService);
        return newService;
    }

    removeService(service: HAPService): void {
        const index = this.services.indexOf(service);
        if (index > -1) {
            this.services.splice(index, 1);
        }
    }
}

/**
 * Homebridge Emulator - provides Homebridge API for plugins
 */
export class HomebridgeEmulator extends EventEmitter implements HomebridgeAPI {
    hap = {
        Service: HAPServiceTypes,
        Characteristic: HAPCharacteristic,
        uuid: {
            generate: (data: string): string => {
                // Simple UUID generation
                let hash = 0;
                for (let i = 0; i < data.length; i++) {
                    const char = data.charCodeAt(i);
                    hash = ((hash << 5) - hash) + char;
                    hash = hash & hash;
                }
                return `00000000-0000-0000-0000-${Math.abs(hash).toString(16).padStart(12, '0')}`;
            },
        },
    };

    platformAccessory = PlatformAccessoryImpl;

    private registeredAccessories = new Map<string, AccessoryPlugin>();
    private registeredPlatforms = new Map<string, DynamicPlatformPlugin>();
    private accessories = new Map<string, PlatformAccessory>();
    private deviceMapping = new Map<string, string>(); // accessory UUID -> device ID

    constructor() {
        super();
    }

    /**
     * Create a log function for a plugin
     */
    createLog(pluginName: string): HomebridgeLog {
        const pluginLogger = Logger.create(`HB:${pluginName}`);

        const log = (message: string, ...params: unknown[]) => {
            pluginLogger.info(message, { params });
        };

        log.info = (message: string, ...params: unknown[]) => pluginLogger.info(message, { params });
        log.warn = (message: string, ...params: unknown[]) => pluginLogger.warn(message, { params });
        log.error = (message: string, ...params: unknown[]) => pluginLogger.error(message);
        log.debug = (message: string, ...params: unknown[]) => pluginLogger.debug(message, { params });

        return log;
    }

    registerAccessory(pluginId: string, accessoryName: string, constructor: AccessoryPlugin): void {
        logger.info(`Plugin registered accessory: ${pluginId}.${accessoryName}`);
        this.registeredAccessories.set(`${pluginId}.${accessoryName}`, constructor);
    }

    registerPlatform(pluginId: string, platformName: string, constructor: DynamicPlatformPlugin): void {
        logger.info(`Plugin registered platform: ${pluginId}.${platformName}`);
        this.registeredPlatforms.set(`${pluginId}.${platformName}`, constructor);
    }

    updatePlatformAccessories(accessories: PlatformAccessory[]): void {
        for (const acc of accessories) {
            this.processAccessory(acc);
        }
    }

    registerPlatformAccessories(pluginId: string, platformName: string, accessories: PlatformAccessory[]): void {
        logger.info(`Plugin ${pluginId} registered ${accessories.length} accessories`);

        for (const acc of accessories) {
            this.accessories.set(acc.UUID, acc);
            this.processAccessory(acc, pluginId);
        }
    }

    unregisterPlatformAccessories(pluginId: string, platformName: string, accessories: PlatformAccessory[]): void {
        for (const acc of accessories) {
            const deviceId = this.deviceMapping.get(acc.UUID);
            if (deviceId) {
                DeviceRegistry.unregister(deviceId);
                this.deviceMapping.delete(acc.UUID);
            }
            this.accessories.delete(acc.UUID);
        }
    }

    /**
     * Process an accessory and convert to internal device
     */
    private processAccessory(accessory: PlatformAccessory, pluginId = 'homebridge'): void {
        const capabilities = this.extractCapabilities(accessory);

        if (capabilities.length === 0) {
            logger.warn(`Accessory ${accessory.displayName} has no mappable capabilities`);
            return;
        }

        // Check if already registered
        const existingDeviceId = this.deviceMapping.get(accessory.UUID);
        if (existingDeviceId) {
            // Update existing device
            logger.debug(`Updating existing device for ${accessory.displayName}`);
            return;
        }

        // Create new device
        const deviceParams: CreateDeviceParams = {
            name: accessory.displayName,
            manufacturer: this.extractManufacturer(accessory),
            model: this.extractModel(accessory),
            capabilities,
            fingerprint: {
                serialNumber: accessory.UUID,
            },
            source: 'homebridge',
            pluginId: `homebridge:${pluginId}`,
            metadata: {
                homebridgeUUID: accessory.UUID,
                context: accessory.context,
            },
        };

        const device = DeviceRegistry.register(deviceParams);
        this.deviceMapping.set(accessory.UUID, device.id);

        // Setup characteristic listeners
        this.setupCharacteristicListeners(accessory, device.id);

        logger.info(`Created device from Homebridge accessory: ${device.name}`);
    }

    /**
     * Extract capabilities from accessory services
     */
    private extractCapabilities(accessory: PlatformAccessory): Capability[] {
        const capabilities: Capability[] = [];
        const addedTypes = new Set<CapabilityType>();

        for (const service of accessory.services) {
            const serviceUUID = service.UUID;
            const mapped = this.mapServiceToCapabilities(serviceUUID);

            for (const cap of mapped) {
                if (!addedTypes.has(cap.type)) {
                    capabilities.push(cap);
                    addedTypes.add(cap.type);
                }
            }
        }

        return capabilities;
    }

    /**
     * Map HAP service UUID to internal capabilities
     */
    private mapServiceToCapabilities(serviceUUID: string): Capability[] {
        const mapping: Record<string, Capability[]> = {
            [HAPServiceTypes.Lightbulb.UUID]: [
                createCapability('light.onoff'),
                createCapability('light.brightness'),
            ],
            [HAPServiceTypes.Switch.UUID]: [createCapability('switch')],
            [HAPServiceTypes.Outlet.UUID]: [createCapability('outlet')],
            [HAPServiceTypes.GarageDoorOpener.UUID]: [createCapability('garage.door')],
            [HAPServiceTypes.LockMechanism.UUID]: [createCapability('lock')],
            [HAPServiceTypes.MotionSensor.UUID]: [createCapability('motion')],
            [HAPServiceTypes.ContactSensor.UUID]: [createCapability('contact')],
            [HAPServiceTypes.Thermostat.UUID]: [createCapability('thermostat')],
            [HAPServiceTypes.Doorbell.UUID]: [createCapability('doorbell')],
            [HAPServiceTypes.Battery.UUID]: [createCapability('battery')],
            [HAPServiceTypes.Fan.UUID]: [createCapability('fan')],
            [HAPServiceTypes.CameraRTPStreamManagement.UUID]: [createCapability('camera.video')],
        };

        return mapping[serviceUUID] ?? [];
    }

    private extractManufacturer(accessory: PlatformAccessory): string {
        const infoService = accessory.getService(HAPServiceTypes.AccessoryInformation.UUID);
        if (infoService) {
            const mfr = infoService.getCharacteristic('Manufacturer');
            if (mfr?.value) return String(mfr.value);
        }
        return 'Homebridge';
    }

    private extractModel(accessory: PlatformAccessory): string {
        const infoService = accessory.getService(HAPServiceTypes.AccessoryInformation.UUID);
        if (infoService) {
            const model = infoService.getCharacteristic('Model');
            if (model?.value) return String(model.value);
        }
        return 'Unknown';
    }

    /**
     * Setup listeners to propagate characteristic changes
     */
    private setupCharacteristicListeners(accessory: PlatformAccessory, deviceId: string): void {
        for (const service of accessory.services) {
            for (const [name, char] of service.characteristics) {
                char.on('change', (value) => {
                    const capability = this.mapCharacteristicToCapability(name);
                    if (capability) {
                        DeviceRegistry.setState(deviceId, capability, value);
                    }
                });
            }
        }

        // Also listen for state change requests from the platform
        EventBus.on('device.state.changed', async (payload) => {
            if (payload.deviceId !== deviceId) return;

            // Find the corresponding characteristic and call its set handler
            const charName = this.mapCapabilityToCharacteristic(payload.capability);
            if (!charName) return;

            for (const service of accessory.services) {
                const char = service.characteristics.get(charName);
                if (char) {
                    await char.handleSet(payload.newState);
                    break;
                }
            }
        });
    }

    private mapCharacteristicToCapability(charName: string): string | null {
        const mapping: Record<string, string> = {
            'On': 'switch',
            'Brightness': 'light.brightness',
            'MotionDetected': 'motion',
            'ContactSensorState': 'contact',
            'CurrentTemperature': 'temperature',
            'BatteryLevel': 'battery',
        };
        return mapping[charName] ?? null;
    }

    private mapCapabilityToCharacteristic(capability: string): string | null {
        const mapping: Record<string, string> = {
            'switch': 'On',
            'light.onoff': 'On',
            'light.brightness': 'Brightness',
            'motion': 'MotionDetected',
            'contact': 'ContactSensorState',
            'temperature': 'CurrentTemperature',
            'battery': 'BatteryLevel',
        };
        return mapping[capability] ?? null;
    }
}

// Singleton instance
export const homebridgeEmulator = new HomebridgeEmulator();

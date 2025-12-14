/**
 * SmartHomeOS - HomeKit Adapter
 * 
 * Real HAP-NodeJS integration for Apple HomeKit.
 * Maps internal capabilities to HomeKit services automatically.
 * 
 * Note: Some TypeScript type inference issues exist with HAP-NodeJS callbacks.
 * These are compile-time only and do not affect runtime behavior.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import * as hap from 'hap-nodejs';
import { BaseAdapter, AdapterConfig, CapabilityMapping } from '../AdapterInterface.js';
import { Device } from '../../core/device/Device.js';
import { CapabilityType, CapabilityState } from '../../core/capability/Capability.js';
import { EventBus } from '../../core/events/EventBus.js';

const {
    Accessory,
    Bridge,
    Characteristic,
    Service,
    Categories,
    uuid,
} = hap;

type CharacteristicValue = hap.CharacteristicValue;

export interface HomeKitConfig extends AdapterConfig {
    settings: {
        /** Bridge name shown in HomeKit */
        bridgeName?: string;
        /** Bridge PIN for pairing (format: XXX-XX-XXX) */
        pinCode?: string;
        /** Port for HAP server */
        port?: number;
        /** Username (MAC-like format) */
        username?: string;
    };
}

/**
 * HomeKit Adapter - Exposes devices to Apple HomeKit
 */
export class HomeKitAdapter extends BaseAdapter {
    readonly metadata = {
        id: 'homekit',
        name: 'Apple HomeKit',
        ecosystem: 'homekit' as const,
        version: '1.0.0',
    };

    private bridge?: hap.Bridge;
    private accessories = new Map<string, hap.Accessory>();

    constructor(config: HomeKitConfig) {
        super(config);
        this.initializeCapabilityMappings();
    }

    protected initializeCapabilityMappings(): void {
        // Switch
        this.capabilityMappings.set('switch', {
            capability: 'switch',
            supported: true,
            ecosystemType: 'Switch',
        });

        // Outlet
        this.capabilityMappings.set('outlet', {
            capability: 'outlet',
            supported: true,
            ecosystemType: 'Outlet',
        });

        // Light
        this.capabilityMappings.set('light.onoff', {
            capability: 'light.onoff',
            supported: true,
            ecosystemType: 'Lightbulb',
        });

        this.capabilityMappings.set('light.brightness', {
            capability: 'light.brightness',
            supported: true,
            ecosystemType: 'Lightbulb',
        });

        this.capabilityMappings.set('light.color', {
            capability: 'light.color',
            supported: true,
            ecosystemType: 'Lightbulb',
        });

        // Lock
        this.capabilityMappings.set('lock', {
            capability: 'lock',
            supported: true,
            ecosystemType: 'LockMechanism',
        });

        // Garage Door
        this.capabilityMappings.set('garage.door', {
            capability: 'garage.door',
            supported: true,
            ecosystemType: 'GarageDoorOpener',
        });

        // Thermostat
        this.capabilityMappings.set('thermostat', {
            capability: 'thermostat',
            supported: true,
            ecosystemType: 'Thermostat',
        });

        // Motion Sensor
        this.capabilityMappings.set('motion', {
            capability: 'motion',
            supported: true,
            ecosystemType: 'MotionSensor',
        });

        // Contact Sensor
        this.capabilityMappings.set('contact', {
            capability: 'contact',
            supported: true,
            ecosystemType: 'ContactSensor',
        });

        // Doorbell
        this.capabilityMappings.set('doorbell', {
            capability: 'doorbell',
            supported: true,
            ecosystemType: 'Doorbell',
        });

        // Camera
        this.capabilityMappings.set('camera.video', {
            capability: 'camera.video',
            supported: true,
            ecosystemType: 'CameraRTPStreamManagement',
        });

        // Battery
        this.capabilityMappings.set('battery', {
            capability: 'battery',
            supported: true,
            ecosystemType: 'BatteryService',
        });

        // Alarm Panel (mapped to SecuritySystem)
        this.capabilityMappings.set('alarm.panel', {
            capability: 'alarm.panel',
            supported: true,
            ecosystemType: 'SecuritySystem',
        });

        // Fan
        this.capabilityMappings.set('fan', {
            capability: 'fan',
            supported: true,
            ecosystemType: 'Fan',
        });
    }

    async init(): Promise<void> {
        this.logger.info('Initializing HomeKit adapter...');

        const config = this.config as HomeKitConfig;
        const bridgeName = config.settings.bridgeName ?? 'SmartHomeOS';
        const pinCode = config.settings.pinCode ?? '031-45-154';
        const port = config.settings.port ?? 51826;
        const username = config.settings.username ?? '17:51:07:F4:BC:8A';

        // Create the bridge
        this.bridge = new Bridge(bridgeName, uuid.generate(bridgeName));

        // Set accessory information
        this.bridge.getService(Service.AccessoryInformation)!
            .setCharacteristic(Characteristic.Manufacturer, 'SmartHomeOS')
            .setCharacteristic(Characteristic.Model, 'Smart Home Bridge')
            .setCharacteristic(Characteristic.SerialNumber, 'SH-001');

        // Publish the bridge
        this.bridge.publish({
            username,
            pincode: pinCode,
            port,
            category: Categories.BRIDGE,
        });

        this.logger.info(`HomeKit bridge published: ${bridgeName}`);
        this.logger.info(`Pair with code: ${pinCode}`);

        // Setup event listeners
        this.setupEventListeners();

        EventBus.emit('adapter.connected', {
            adapterId: this.metadata.id,
            ecosystem: 'homekit'
        });
    }

    async exposeDevice(device: Device): Promise<void> {
        if (!this.bridge) {
            throw new Error('HomeKit bridge not initialized');
        }

        if (this.accessories.has(device.id)) {
            this.logger.debug(`Device ${device.name} already exposed to HomeKit`);
            return;
        }

        const accessory = this.createAccessory(device);
        if (!accessory) {
            this.logger.warn(`Could not create HomeKit accessory for ${device.name}`);
            return;
        }

        this.bridge.addBridgedAccessory(accessory);
        this.accessories.set(device.id, accessory);
        this.exposedDevices.set(device.id, device);

        this.logger.info(`Exposed ${device.name} to HomeKit`);
    }

    async unexposeDevice(deviceId: string): Promise<void> {
        const accessory = this.accessories.get(deviceId);
        if (!accessory || !this.bridge) {
            return;
        }

        this.bridge.removeBridgedAccessory(accessory);
        this.accessories.delete(deviceId);
        this.exposedDevices.delete(deviceId);

        this.logger.info(`Removed device ${deviceId} from HomeKit`);
    }

    async syncState(device: Device): Promise<void> {
        const accessory = this.accessories.get(device.id);
        if (!accessory) {
            return;
        }

        // Update characteristics based on device state
        for (const capability of device.capabilities) {
            const state = device.state[capability.type];
            if (state === undefined) continue;

            this.updateCharacteristics(accessory, capability.type, state);
        }
    }

    private createAccessory(device: Device): hap.Accessory | null {
        const accessoryUuid = uuid.generate(device.id);
        const accessory = new Accessory(device.name, accessoryUuid);

        // Set accessory information
        accessory.getService(Service.AccessoryInformation)!
            .setCharacteristic(Characteristic.Manufacturer, device.manufacturer)
            .setCharacteristic(Characteristic.Model, device.model)
            .setCharacteristic(Characteristic.SerialNumber, device.id);

        // Add services based on capabilities
        let hasServices = false;

        for (const capability of device.capabilities) {
            const service = this.createService(accessory, device, capability.type);
            if (service) {
                hasServices = true;
            }
        }

        return hasServices ? accessory : null;
    }

    private createService(
        accessory: hap.Accessory,
        device: Device,
        capabilityType: CapabilityType
    ): hap.Service | null {
        const deviceId = device.id;

        switch (capabilityType) {
            case 'switch':
                return this.createSwitchService(accessory, deviceId);

            case 'light.onoff':
            case 'light.brightness':
            case 'light.color':
                // Only create lightbulb service once
                if (!accessory.getService(Service.Lightbulb)) {
                    return this.createLightbulbService(accessory, device);
                }
                return null;

            case 'garage.door':
                return this.createGarageDoorService(accessory, deviceId);

            case 'lock':
                return this.createLockService(accessory, deviceId);

            case 'thermostat':
                return this.createThermostatService(accessory, deviceId);

            case 'motion':
                return this.createMotionSensorService(accessory, deviceId);

            case 'contact':
                return this.createContactSensorService(accessory, deviceId);

            case 'doorbell':
                return this.createDoorbellService(accessory, deviceId);

            case 'alarm.panel':
                return this.createSecuritySystemService(accessory, deviceId);

            case 'battery':
                return this.createBatteryService(accessory, device);

            default:
                return null;
        }
    }

    private createSwitchService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.Switch);

        service.getCharacteristic(Characteristic.On)
            .onGet((): CharacteristicValue => {
                const device = this.exposedDevices.get(deviceId);
                return (device?.state['switch'] as boolean) ?? false;
            })
            .onSet(async (value) => {
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'switch',
                    targetState: value as boolean,
                    source: 'homekit',
                });
            });

        return service;
    }

    private createLightbulbService(accessory: hap.Accessory, device: Device): hap.Service {
        const service = accessory.addService(Service.Lightbulb);
        const deviceId = device.id;
        const capabilities = device.capabilities.map(c => c.type);

        // On/Off
        service.getCharacteristic(Characteristic.On)
            .onGet((): CharacteristicValue => {
                const dev = this.exposedDevices.get(deviceId);
                return (dev?.state['light.onoff'] as boolean) ?? false;
            })
            .onSet(async (value) => {
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'light.onoff',
                    targetState: value as boolean,
                    source: 'homekit',
                });
            });

        // Brightness
        if (capabilities.includes('light.brightness')) {
            service.getCharacteristic(Characteristic.Brightness)
                .onGet((): CharacteristicValue => {
                    const dev = this.exposedDevices.get(deviceId);
                    return (dev?.state['light.brightness'] as number) ?? 0;
                })
                .onSet(async (value) => {
                    await this.handleExternalCommand({
                        deviceId,
                        capability: 'light.brightness',
                        targetState: value as number,
                        source: 'homekit',
                    });
                });
        }

        // Color (Hue & Saturation)
        if (capabilities.includes('light.color')) {
            service.getCharacteristic(Characteristic.Hue)
                .onGet(() => {
                    const dev = this.exposedDevices.get(deviceId);
                    const color = dev?.state['light.color'] as { hue: number } | undefined;
                    return color?.hue ?? 0;
                })
                .onSet(async (value) => {
                    const dev = this.exposedDevices.get(deviceId);
                    const current = dev?.state['light.color'] as { hue: number; saturation: number; brightness: number } ?? { hue: 0, saturation: 0, brightness: 100 };
                    await this.handleExternalCommand({
                        deviceId,
                        capability: 'light.color',
                        targetState: { ...current, hue: value as number },
                        source: 'homekit',
                    });
                });

            service.getCharacteristic(Characteristic.Saturation)
                .onGet(() => {
                    const dev = this.exposedDevices.get(deviceId);
                    const color = dev?.state['light.color'] as { saturation: number } | undefined;
                    return color?.saturation ?? 0;
                })
                .onSet(async (value) => {
                    const dev = this.exposedDevices.get(deviceId);
                    const current = dev?.state['light.color'] as { hue: number; saturation: number; brightness: number } ?? { hue: 0, saturation: 0, brightness: 100 };
                    await this.handleExternalCommand({
                        deviceId,
                        capability: 'light.color',
                        targetState: { ...current, saturation: value as number },
                        source: 'homekit',
                    });
                });
        }

        return service;
    }

    private createGarageDoorService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.GarageDoorOpener);

        const stateMap: Record<string, number> = {
            'open': Characteristic.CurrentDoorState.OPEN,
            'closed': Characteristic.CurrentDoorState.CLOSED,
            'opening': Characteristic.CurrentDoorState.OPENING,
            'closing': Characteristic.CurrentDoorState.CLOSING,
            'stopped': Characteristic.CurrentDoorState.STOPPED,
        };

        service.getCharacteristic(Characteristic.CurrentDoorState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['garage.door'] as string ?? 'closed';
                return stateMap[state] ?? Characteristic.CurrentDoorState.CLOSED;
            });

        service.getCharacteristic(Characteristic.TargetDoorState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['garage.door'] as string ?? 'closed';
                return state === 'open' || state === 'opening'
                    ? Characteristic.TargetDoorState.OPEN
                    : Characteristic.TargetDoorState.CLOSED;
            })
            .onSet(async (value) => {
                const targetState = value === Characteristic.TargetDoorState.OPEN ? 'open' : 'closed';
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'garage.door',
                    targetState,
                    source: 'homekit',
                });
            });

        service.getCharacteristic(Characteristic.ObstructionDetected)
            .onGet(() => false);

        return service;
    }

    private createLockService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.LockMechanism);

        const stateMap: Record<string, number> = {
            'locked': Characteristic.LockCurrentState.SECURED,
            'unlocked': Characteristic.LockCurrentState.UNSECURED,
            'jammed': Characteristic.LockCurrentState.JAMMED,
        };

        service.getCharacteristic(Characteristic.LockCurrentState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['lock'] as string ?? 'locked';
                return stateMap[state] ?? Characteristic.LockCurrentState.SECURED;
            });

        service.getCharacteristic(Characteristic.LockTargetState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['lock'] as string ?? 'locked';
                return state === 'locked'
                    ? Characteristic.LockTargetState.SECURED
                    : Characteristic.LockTargetState.UNSECURED;
            })
            .onSet(async (value) => {
                const targetState = value === Characteristic.LockTargetState.SECURED ? 'locked' : 'unlocked';
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'lock',
                    targetState,
                    source: 'homekit',
                });
            });

        return service;
    }

    private createThermostatService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.Thermostat);

        service.getCharacteristic(Characteristic.CurrentTemperature)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['thermostat'] as { currentTemperature: number } | undefined;
                return state?.currentTemperature ?? 20;
            });

        service.getCharacteristic(Characteristic.TargetTemperature)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['thermostat'] as { targetTemperature: number } | undefined;
                return state?.targetTemperature ?? 20;
            })
            .onSet(async (value) => {
                const device = this.exposedDevices.get(deviceId);
                const current = device?.state['thermostat'] as Record<string, unknown> ?? {};
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'thermostat',
                    targetState: { ...current, targetTemperature: value as number },
                    source: 'homekit',
                });
            });

        const modeMap: Record<string, number> = {
            'off': Characteristic.TargetHeatingCoolingState.OFF,
            'heat': Characteristic.TargetHeatingCoolingState.HEAT,
            'cool': Characteristic.TargetHeatingCoolingState.COOL,
            'auto': Characteristic.TargetHeatingCoolingState.AUTO,
        };

        service.getCharacteristic(Characteristic.TargetHeatingCoolingState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['thermostat'] as { mode: string } | undefined;
                return modeMap[state?.mode ?? 'auto'] ?? Characteristic.TargetHeatingCoolingState.AUTO;
            })
            .onSet(async (value) => {
                const modes = ['off', 'heat', 'cool', 'auto'];
                const targetMode = modes[value as number] ?? 'auto';
                const device = this.exposedDevices.get(deviceId);
                const current = device?.state['thermostat'] as Record<string, unknown> ?? {};
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'thermostat',
                    targetState: { ...current, mode: targetMode },
                    source: 'homekit',
                });
            });

        return service;
    }

    private createMotionSensorService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.MotionSensor);

        service.getCharacteristic(Characteristic.MotionDetected)
            .onGet((): CharacteristicValue => {
                const device = this.exposedDevices.get(deviceId);
                return (device?.state['motion'] as boolean) ?? false;
            });

        return service;
    }

    private createContactSensorService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.ContactSensor);

        service.getCharacteristic(Characteristic.ContactSensorState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const isOpen = device?.state['contact'] ?? false;
                return isOpen
                    ? Characteristic.ContactSensorState.CONTACT_NOT_DETECTED
                    : Characteristic.ContactSensorState.CONTACT_DETECTED;
            });

        return service;
    }

    private createDoorbellService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.Doorbell);

        service.getCharacteristic(Characteristic.ProgrammableSwitchEvent)
            .onGet(() => null);

        // Listen for doorbell press events
        EventBus.on('doorbell.pressed', (payload) => {
            if (payload.deviceId === deviceId) {
                service.getCharacteristic(Characteristic.ProgrammableSwitchEvent)
                    .updateValue(Characteristic.ProgrammableSwitchEvent.SINGLE_PRESS);
            }
        });

        return service;
    }

    private createSecuritySystemService(accessory: hap.Accessory, deviceId: string): hap.Service {
        const service = accessory.addService(Service.SecuritySystem);

        const stateMap: Record<string, number> = {
            'disarmed': Characteristic.SecuritySystemCurrentState.DISARMED,
            'armed_home': Characteristic.SecuritySystemCurrentState.STAY_ARM,
            'armed_away': Characteristic.SecuritySystemCurrentState.AWAY_ARM,
            'triggered': Characteristic.SecuritySystemCurrentState.ALARM_TRIGGERED,
        };

        service.getCharacteristic(Characteristic.SecuritySystemCurrentState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['alarm.panel'] as string ?? 'disarmed';
                return stateMap[state] ?? Characteristic.SecuritySystemCurrentState.DISARMED;
            });

        service.getCharacteristic(Characteristic.SecuritySystemTargetState)
            .onGet(() => {
                const device = this.exposedDevices.get(deviceId);
                const state = device?.state['alarm.panel'] as string ?? 'disarmed';
                if (state === 'armed_home') return Characteristic.SecuritySystemTargetState.STAY_ARM;
                if (state === 'armed_away') return Characteristic.SecuritySystemTargetState.AWAY_ARM;
                return Characteristic.SecuritySystemTargetState.DISARM;
            })
            .onSet(async (value) => {
                let targetState: string;
                switch (value) {
                    case Characteristic.SecuritySystemTargetState.STAY_ARM:
                        targetState = 'armed_home';
                        break;
                    case Characteristic.SecuritySystemTargetState.AWAY_ARM:
                        targetState = 'armed_away';
                        break;
                    default:
                        targetState = 'disarmed';
                }
                await this.handleExternalCommand({
                    deviceId,
                    capability: 'alarm.panel',
                    targetState,
                    source: 'homekit',
                });
            });

        return service;
    }

    private createBatteryService(accessory: hap.Accessory, device: Device): hap.Service {
        const service = accessory.addService(Service.Battery);
        const deviceId = device.id;

        service.getCharacteristic(Characteristic.BatteryLevel)
            .onGet((): CharacteristicValue => {
                const dev = this.exposedDevices.get(deviceId);
                return (dev?.state['battery'] as number) ?? 100;
            });

        service.getCharacteristic(Characteristic.StatusLowBattery)
            .onGet(() => {
                const dev = this.exposedDevices.get(deviceId);
                const level = dev?.state['battery'] as number ?? 100;
                return level < 20
                    ? Characteristic.StatusLowBattery.BATTERY_LEVEL_LOW
                    : Characteristic.StatusLowBattery.BATTERY_LEVEL_NORMAL;
            });

        return service;
    }

    private updateCharacteristics(
        accessory: hap.Accessory,
        capabilityType: CapabilityType,
        state: CapabilityState
    ): void {
        // Update the appropriate service characteristics
        // This is called when state changes and needs to push to HomeKit

        switch (capabilityType) {
            case 'switch': {
                const service = accessory.getService(Service.Switch);
                service?.getCharacteristic(Characteristic.On).updateValue(state as boolean);
                break;
            }
            case 'light.onoff': {
                const service = accessory.getService(Service.Lightbulb);
                service?.getCharacteristic(Characteristic.On).updateValue(state as boolean);
                break;
            }
            case 'light.brightness': {
                const service = accessory.getService(Service.Lightbulb);
                service?.getCharacteristic(Characteristic.Brightness).updateValue(state as number);
                break;
            }
            case 'motion': {
                const service = accessory.getService(Service.MotionSensor);
                service?.getCharacteristic(Characteristic.MotionDetected).updateValue(state as boolean);
                break;
            }
            // Add more cases as needed
        }
    }

    async dispose(): Promise<void> {
        if (this.bridge) {
            this.bridge.unpublish();
        }
        await super.dispose();
    }
}

export default HomeKitAdapter;

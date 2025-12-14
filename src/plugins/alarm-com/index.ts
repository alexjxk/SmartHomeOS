/**
 * SmartHomeOS - Alarm.com Plugin
 * 
 * Supports Alarm.com security panels and sensors.
 */

import { BasePlugin, PluginConfig, PluginMetadata } from '../PluginInterface.js';
import { Device } from '../../core/device/Device.js';
import { CapabilityState, createCapability } from '../../core/capability/Capability.js';

export interface AlarmComConfig extends PluginConfig {
    settings: {
        /** Polling interval in seconds */
        pollingInterval?: number;
    };
    credentials?: {
        username: string;
        password: string;
        twoFactorCode?: string;
    };
}

interface AlarmComDevice {
    id: string;
    name: string;
    type: 'panel' | 'motion' | 'contact' | 'glass_break' | 'smoke' | 'co';
    partitionId?: number;
    zoneId?: number;
}

type AlarmState = 'disarmed' | 'arming' | 'armed_home' | 'armed_away' | 'triggered';

/**
 * Alarm.com Plugin - Security System
 */
export class AlarmComPlugin extends BasePlugin {
    readonly metadata: PluginMetadata = {
        id: 'alarm-com',
        name: 'Alarm.com',
        version: '1.0.0',
        author: 'SmartHomeOS',
        description: 'Support for Alarm.com security panels and sensors',
        deviceTypes: ['alarm', 'motion', 'contact', 'smoke'],
    };

    private alarmDevices = new Map<string, AlarmComDevice>();
    private pollingTimer?: NodeJS.Timeout;

    async init(): Promise<void> {
        this.logger.info('Initializing Alarm.com plugin...');

        if (!this.config.credentials) {
            throw new Error('Alarm.com credentials required');
        }

        // TODO: Authenticate with Alarm.com
        // Note: Alarm.com uses unofficial API, may require reverse engineering

        this.logger.info('Alarm.com plugin initialized');
    }

    async discoverDevices(): Promise<Device[]> {
        this.logger.info('Discovering Alarm.com devices...');

        // TODO: Implement actual Alarm.com API discovery

        const stubDevices: AlarmComDevice[] = [
            // Example stubs:
            // { id: 'panel-1', name: 'Security Panel', type: 'panel', partitionId: 1 },
            // { id: 'zone-1', name: 'Front Door', type: 'contact', zoneId: 1 },
            // { id: 'zone-2', name: 'Living Room Motion', type: 'motion', zoneId: 2 },
        ];

        const devices: Device[] = [];

        for (const alarmDevice of stubDevices) {
            const capabilities = this.mapAlarmCapabilities(alarmDevice);

            const device = this.registerDevice({
                name: alarmDevice.name,
                manufacturer: 'Alarm.com',
                model: alarmDevice.type,
                capabilities,
                fingerprint: {
                    serialNumber: alarmDevice.id,
                },
                metadata: {
                    partitionId: alarmDevice.partitionId,
                    zoneId: alarmDevice.zoneId,
                    sensorType: alarmDevice.type,
                },
            });

            this.alarmDevices.set(device.id, alarmDevice);
            devices.push(device);
        }

        this.startPolling();
        return devices;
    }

    private mapAlarmCapabilities(device: AlarmComDevice) {
        switch (device.type) {
            case 'panel':
                return [createCapability('alarm.panel')];
            case 'motion':
                return [createCapability('motion')];
            case 'contact':
                return [createCapability('contact')];
            case 'smoke':
                return [createCapability('smoke')];
            case 'co':
                return [createCapability('carbonMonoxide')];
            case 'glass_break':
                return [createCapability('motion')]; // Map to motion for simplicity
            default:
                return [];
        }
    }

    async handleStateChange(deviceId: string, capability: string, state: CapabilityState): Promise<boolean> {
        const alarmDevice = this.alarmDevices.get(deviceId);
        if (!alarmDevice) {
            return false;
        }

        // Only the panel can be controlled
        if (alarmDevice.type !== 'panel' || capability !== 'alarm.panel') {
            this.logger.warn(`Cannot control ${capability} on ${alarmDevice.type}`);
            return false;
        }

        const alarmState = state as AlarmState;
        this.logger.info(`Setting alarm to ${alarmState}`);

        // TODO: Send arm/disarm command to Alarm.com
        // This likely requires the user's PIN code

        switch (alarmState) {
            case 'disarmed':
                // TODO: Disarm the system
                break;
            case 'armed_home':
                // TODO: Arm in stay mode
                break;
            case 'armed_away':
                // TODO: Arm in away mode
                break;
            default:
                return false;
        }

        this.updateState(deviceId, capability, state);
        return true;
    }

    private startPolling(): void {
        const interval = (this.config as AlarmComConfig).settings.pollingInterval ?? 30;

        this.pollingTimer = setInterval(async () => {
            await this.refreshState();
        }, interval * 1000);
    }

    async refreshState(deviceId?: string): Promise<void> {
        // TODO: Fetch current state from Alarm.com
        // This includes panel state and all sensor states
        this.logger.debug('Refreshing Alarm.com device state');
    }

    async dispose(): Promise<void> {
        if (this.pollingTimer) {
            clearInterval(this.pollingTimer);
        }
        await super.dispose();
    }
}

export default AlarmComPlugin;

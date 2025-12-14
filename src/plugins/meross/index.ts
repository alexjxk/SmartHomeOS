/**
 * SmartHomeOS - Meross Plugin
 * 
 * Supports Meross garage door openers and smart plugs.
 */

import { BasePlugin, PluginConfig, PluginMetadata } from '../PluginInterface.js';
import { Device } from '../../core/device/Device.js';
import { CapabilityState, createCapability } from '../../core/capability/Capability.js';

export interface MerossConfig extends PluginConfig {
    settings: {
        /** Polling interval in seconds */
        pollingInterval?: number;
    };
    credentials?: {
        email: string;
        password: string;
    };
}

interface MerossDevice {
    uuid: string;
    devName: string;
    deviceType: string;
    fmwareVersion: string;
    channels: number;
    domain?: string;
}

/**
 * Meross Plugin - Garage Door Openers
 */
export class MerossPlugin extends BasePlugin {
    readonly metadata: PluginMetadata = {
        id: 'meross',
        name: 'Meross',
        version: '1.0.0',
        author: 'SmartHomeOS',
        description: 'Support for Meross garage door openers and smart devices',
        deviceTypes: ['garage', 'switch'],
    };

    private merossDevices = new Map<string, MerossDevice>();
    private pollingTimer?: NodeJS.Timeout;

    async init(): Promise<void> {
        this.logger.info('Initializing Meross plugin...');

        if (!this.config.credentials) {
            throw new Error('Meross credentials required');
        }

        // TODO: Authenticate with Meross Cloud
        // https://github.com/albertogeniola/MerossIot

        this.logger.info('Meross plugin initialized');
    }

    async discoverDevices(): Promise<Device[]> {
        this.logger.info('Discovering Meross devices...');

        // TODO: Implement actual Meross API discovery

        const stubDevices: MerossDevice[] = [
            // Example stub:
            // {
            //   uuid: '1234567890abcdef',
            //   devName: 'Garage Door',
            //   deviceType: 'msg100',
            //   fmwareVersion: '3.1.4',
            //   channels: 1,
            // },
        ];

        const devices: Device[] = [];

        for (const merossDevice of stubDevices) {
            const capabilities = this.mapMerossCapabilities(merossDevice);

            const device = this.registerDevice({
                name: merossDevice.devName,
                manufacturer: 'Meross',
                model: merossDevice.deviceType,
                firmware: merossDevice.fmwareVersion,
                capabilities,
                fingerprint: {
                    serialNumber: merossDevice.uuid,
                },
                metadata: {
                    merossUuid: merossDevice.uuid,
                    channels: merossDevice.channels,
                    domain: merossDevice.domain,
                },
            });

            this.merossDevices.set(device.id, merossDevice);
            devices.push(device);
        }

        this.startPolling();
        return devices;
    }

    private mapMerossCapabilities(device: MerossDevice) {
        const type = device.deviceType.toLowerCase();

        // MSG100 = Garage door opener
        if (type.includes('msg')) {
            return [createCapability('garage.door')];
        }

        // MSS = Smart switch/plug
        if (type.includes('mss')) {
            return [createCapability('switch')];
        }

        return [createCapability('switch')];
    }

    async handleStateChange(deviceId: string, capability: string, state: CapabilityState): Promise<boolean> {
        const merossDevice = this.merossDevices.get(deviceId);
        if (!merossDevice) {
            return false;
        }

        this.logger.info(`Setting ${capability} to ${JSON.stringify(state)} for ${merossDevice.devName}`);

        if (capability === 'garage.door') {
            const doorState = state as string;

            // Garage door can only be toggled, not set to specific state
            if (doorState === 'open' || doorState === 'opening') {
                // TODO: Send open command
                this.logger.info('Opening garage door');
            } else if (doorState === 'closed' || doorState === 'closing') {
                // TODO: Send close command
                this.logger.info('Closing garage door');
            }

            this.updateState(deviceId, capability, state);
            return true;
        }

        if (capability === 'switch') {
            // TODO: Send switch command to Meross device
            this.updateState(deviceId, capability, state);
            return true;
        }

        return false;
    }

    private startPolling(): void {
        const interval = (this.config as MerossConfig).settings.pollingInterval ?? 10;

        this.pollingTimer = setInterval(async () => {
            await this.refreshState();
        }, interval * 1000);
    }

    async refreshState(deviceId?: string): Promise<void> {
        // TODO: Fetch current state from Meross API
        // Important: garage door state (open/closed) should be polled frequently
        this.logger.debug('Refreshing Meross device state');
    }

    async dispose(): Promise<void> {
        if (this.pollingTimer) {
            clearInterval(this.pollingTimer);
        }
        await super.dispose();
    }
}

export default MerossPlugin;

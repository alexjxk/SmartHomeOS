/**
 * SmartHomeOS - Google Home Adapter
 * 
 * Stub for Google Smart Home API integration.
 */

import { BaseAdapter, AdapterConfig } from '../AdapterInterface.js';
import { Device } from '../../core/device/Device.js';
import { CapabilityType } from '../../core/capability/Capability.js';
import { EventBus } from '../../core/events/EventBus.js';

export interface GoogleHomeConfig extends AdapterConfig {
    settings: {
        /** Google Cloud Project ID */
        projectId?: string;
        /** Service account key path */
        serviceAccountKey?: string;
        /** Fulfillment URL */
        fulfillmentUrl?: string;
    };
}

/**
 * Google Smart Home Adapter
 */
export class GoogleHomeAdapter extends BaseAdapter {
    readonly metadata = {
        id: 'google-home',
        name: 'Google Home',
        ecosystem: 'googleHome' as const,
        version: '1.0.0',
    };

    constructor(config: GoogleHomeConfig) {
        super(config);
        this.initializeCapabilityMappings();
    }

    protected initializeCapabilityMappings(): void {
        // Map capabilities to Google Smart Home traits
        // https://developers.google.com/assistant/smarthome/traits

        this.capabilityMappings.set('switch', {
            capability: 'switch',
            supported: true,
            ecosystemType: 'action.devices.traits.OnOff',
        });

        this.capabilityMappings.set('light.onoff', {
            capability: 'light.onoff',
            supported: true,
            ecosystemType: 'action.devices.traits.OnOff',
        });

        this.capabilityMappings.set('light.brightness', {
            capability: 'light.brightness',
            supported: true,
            ecosystemType: 'action.devices.traits.Brightness',
        });

        this.capabilityMappings.set('light.color', {
            capability: 'light.color',
            supported: true,
            ecosystemType: 'action.devices.traits.ColorSetting',
        });

        this.capabilityMappings.set('thermostat', {
            capability: 'thermostat',
            supported: true,
            ecosystemType: 'action.devices.traits.TemperatureSetting',
        });

        this.capabilityMappings.set('lock', {
            capability: 'lock',
            supported: true,
            ecosystemType: 'action.devices.traits.LockUnlock',
        });

        this.capabilityMappings.set('garage.door', {
            capability: 'garage.door',
            supported: true,
            ecosystemType: 'action.devices.traits.OpenClose',
        });

        this.capabilityMappings.set('fan', {
            capability: 'fan',
            supported: true,
            ecosystemType: 'action.devices.traits.FanSpeed',
        });

        this.capabilityMappings.set('camera.video', {
            capability: 'camera.video',
            supported: true,
            ecosystemType: 'action.devices.traits.CameraStream',
        });

        this.capabilityMappings.set('alarm.panel', {
            capability: 'alarm.panel',
            supported: true,
            ecosystemType: 'action.devices.traits.ArmDisarm',
        });

        this.capabilityMappings.set('media.player', {
            capability: 'media.player',
            supported: true,
            ecosystemType: 'action.devices.traits.MediaState',
        });
    }

    async init(): Promise<void> {
        this.logger.info('Initializing Google Home adapter...');

        // TODO: Setup OAuth server for account linking
        // TODO: Setup fulfillment endpoint
        // TODO: Request Sync when devices change

        this.setupEventListeners();

        EventBus.emit('adapter.connected', {
            adapterId: this.metadata.id,
            ecosystem: 'googleHome'
        });

        this.logger.info('Google Home adapter initialized (stub)');
    }

    async exposeDevice(device: Device): Promise<void> {
        // TODO: Trigger Request Sync to update Google Home

        this.exposedDevices.set(device.id, device);
        this.logger.info(`Exposed ${device.name} to Google Home`);
    }

    async unexposeDevice(deviceId: string): Promise<void> {
        // TODO: Trigger Request Sync to update Google Home

        this.exposedDevices.delete(deviceId);
        this.logger.info(`Removed device ${deviceId} from Google Home`);
    }

    async syncState(device: Device): Promise<void> {
        // TODO: Send Report State to Google Home Graph API
        // This proactively updates Google about state changes

        this.logger.debug(`Syncing state for ${device.name} to Google Home`);
    }

    /**
     * Handle incoming Google Smart Home intent
     * This would be called by the fulfillment endpoint
     */
    async handleIntent(intent: GoogleIntent): Promise<GoogleResponse> {
        const { requestId } = intent;

        this.logger.info(`Received Google intent: ${intent.inputs[0].intent}`);

        switch (intent.inputs[0].intent) {
            case 'action.devices.SYNC':
                return this.handleSync(requestId);

            case 'action.devices.QUERY':
                return this.handleQuery(requestId, intent.inputs[0].payload as GoogleQueryPayload);

            case 'action.devices.EXECUTE':
                return this.handleExecute(requestId, intent.inputs[0].payload as GoogleExecutePayload);

            case 'action.devices.DISCONNECT':
                return this.handleDisconnect(requestId);

            default:
                return { requestId, payload: {} };
        }
    }

    private handleSync(requestId: string): GoogleResponse {
        const devices = Array.from(this.exposedDevices.values()).map(device => ({
            id: device.id,
            type: this.getDeviceType(device),
            traits: this.getTraits(device),
            name: {
                name: device.name,
                defaultNames: [device.name],
                nicknames: [device.name],
            },
            willReportState: true,
            deviceInfo: {
                manufacturer: device.manufacturer,
                model: device.model,
                hwVersion: '1.0',
                swVersion: device.firmware ?? '1.0',
            },
            attributes: this.getAttributes(device),
        }));

        return {
            requestId,
            payload: {
                agentUserId: 'smarthomeos-user',
                devices,
            },
        };
    }

    private handleQuery(requestId: string, payload: GoogleQueryPayload): GoogleResponse {
        const deviceStates: Record<string, unknown> = {};

        for (const deviceQuery of payload.devices) {
            const device = this.exposedDevices.get(deviceQuery.id);
            if (device) {
                deviceStates[device.id] = {
                    online: device.online,
                    ...this.getDeviceState(device),
                };
            } else {
                deviceStates[deviceQuery.id] = {
                    online: false,
                    status: 'ERROR',
                    errorCode: 'deviceNotFound',
                };
            }
        }

        return {
            requestId,
            payload: { devices: deviceStates },
        };
    }

    private handleExecute(requestId: string, payload: GoogleExecutePayload): GoogleResponse {
        const commandResults: unknown[] = [];

        for (const command of payload.commands) {
            for (const deviceExec of command.devices) {
                for (const execution of command.execution) {
                    const result = this.executeCommand(deviceExec.id, execution);
                    commandResults.push({
                        ids: [deviceExec.id],
                        status: result.success ? 'SUCCESS' : 'ERROR',
                        states: result.states,
                        errorCode: result.errorCode,
                    });
                }
            }
        }

        return {
            requestId,
            payload: { commands: commandResults },
        };
    }

    private handleDisconnect(requestId: string): GoogleResponse {
        // User unlinked their account
        this.logger.info('Google Home account disconnected');
        return { requestId, payload: {} };
    }

    private executeCommand(
        deviceId: string,
        execution: { command: string; params: Record<string, unknown> }
    ): { success: boolean; states?: Record<string, unknown>; errorCode?: string } {
        const device = this.exposedDevices.get(deviceId);
        if (!device) {
            return { success: false, errorCode: 'deviceNotFound' };
        }

        const { command, params } = execution;

        switch (command) {
            case 'action.devices.commands.OnOff': {
                const capability = device.capabilities.some(c => c.type.startsWith('light'))
                    ? 'light.onoff'
                    : 'switch';
                this.handleExternalCommand({
                    deviceId,
                    capability,
                    targetState: params.on as boolean,
                    source: 'googleHome',
                });
                return { success: true, states: { on: params.on } };
            }

            case 'action.devices.commands.BrightnessAbsolute': {
                this.handleExternalCommand({
                    deviceId,
                    capability: 'light.brightness',
                    targetState: params.brightness as number,
                    source: 'googleHome',
                });
                return { success: true, states: { brightness: params.brightness } };
            }

            case 'action.devices.commands.ThermostatTemperatureSetpoint': {
                const currentState = device.state['thermostat'] as Record<string, unknown> ?? {};
                this.handleExternalCommand({
                    deviceId,
                    capability: 'thermostat',
                    targetState: { ...currentState, targetTemperature: params.thermostatTemperatureSetpoint },
                    source: 'googleHome',
                });
                return {
                    success: true,
                    states: { thermostatTemperatureSetpoint: params.thermostatTemperatureSetpoint }
                };
            }

            case 'action.devices.commands.LockUnlock': {
                this.handleExternalCommand({
                    deviceId,
                    capability: 'lock',
                    targetState: params.lock ? 'locked' : 'unlocked',
                    source: 'googleHome',
                });
                return { success: true, states: { isLocked: params.lock } };
            }

            case 'action.devices.commands.OpenClose': {
                this.handleExternalCommand({
                    deviceId,
                    capability: 'garage.door',
                    targetState: params.openPercent === 100 ? 'open' : 'closed',
                    source: 'googleHome',
                });
                return { success: true, states: { openPercent: params.openPercent } };
            }

            default:
                return { success: false, errorCode: 'functionNotSupported' };
        }
    }

    private getDeviceType(device: Device): string {
        for (const cap of device.capabilities) {
            switch (cap.type) {
                case 'light.onoff':
                case 'light.brightness':
                case 'light.color':
                    return 'action.devices.types.LIGHT';
                case 'switch':
                    return 'action.devices.types.SWITCH';
                case 'thermostat':
                    return 'action.devices.types.THERMOSTAT';
                case 'lock':
                    return 'action.devices.types.LOCK';
                case 'garage.door':
                    return 'action.devices.types.GARAGE';
                case 'camera.video':
                    return 'action.devices.types.CAMERA';
                case 'doorbell':
                    return 'action.devices.types.DOORBELL';
                case 'fan':
                    return 'action.devices.types.FAN';
                case 'alarm.panel':
                    return 'action.devices.types.SECURITYSYSTEM';
            }
        }
        return 'action.devices.types.SWITCH';
    }

    private getTraits(device: Device): string[] {
        const traits: string[] = [];

        for (const cap of device.capabilities) {
            const mapping = this.capabilityMappings.get(cap.type);
            if (mapping?.supported && !traits.includes(mapping.ecosystemType)) {
                traits.push(mapping.ecosystemType);
            }
        }

        return traits;
    }

    private getAttributes(device: Device): Record<string, unknown> {
        const attributes: Record<string, unknown> = {};

        for (const cap of device.capabilities) {
            switch (cap.type) {
                case 'thermostat':
                    attributes.availableThermostatModes = ['off', 'heat', 'cool', 'auto'];
                    attributes.thermostatTemperatureUnit = 'C';
                    break;
                case 'light.color':
                    attributes.colorModel = 'hsv';
                    break;
                case 'camera.video':
                    attributes.cameraStreamSupportedProtocols = ['hls', 'webrtc'];
                    attributes.cameraStreamNeedAuthToken = false;
                    break;
            }
        }

        return attributes;
    }

    private getDeviceState(device: Device): Record<string, unknown> {
        const state: Record<string, unknown> = {};

        for (const cap of device.capabilities) {
            const capState = device.state[cap.type];
            if (capState === undefined) continue;

            switch (cap.type) {
                case 'switch':
                case 'light.onoff':
                    state.on = capState as boolean;
                    break;
                case 'light.brightness':
                    state.brightness = capState as number;
                    break;
                case 'thermostat':
                    const thermo = capState as { currentTemperature: number; targetTemperature: number; mode: string };
                    state.thermostatTemperatureAmbient = thermo.currentTemperature;
                    state.thermostatTemperatureSetpoint = thermo.targetTemperature;
                    state.thermostatMode = thermo.mode;
                    break;
                case 'lock':
                    state.isLocked = capState === 'locked';
                    break;
                case 'garage.door':
                    state.openPercent = capState === 'open' ? 100 : 0;
                    break;
            }
        }

        return state;
    }
}

// Google Smart Home types
interface GoogleIntent {
    requestId: string;
    inputs: Array<{
        intent: string;
        payload?: unknown;
    }>;
}

interface GoogleQueryPayload {
    devices: Array<{ id: string }>;
}

interface GoogleExecutePayload {
    commands: Array<{
        devices: Array<{ id: string }>;
        execution: Array<{
            command: string;
            params: Record<string, unknown>;
        }>;
    }>;
}

interface GoogleResponse {
    requestId: string;
    payload: Record<string, unknown>;
}

export default GoogleHomeAdapter;

/**
 * SmartHomeOS - Alexa Adapter
 * 
 * Stub for Amazon Alexa Smart Home Skill integration.
 */

import { BaseAdapter, AdapterConfig, ExternalCommand } from '../AdapterInterface.js';
import { Device } from '../../core/device/Device.js';
import { CapabilityType } from '../../core/capability/Capability.js';
import { EventBus } from '../../core/events/EventBus.js';

export interface AlexaConfig extends AdapterConfig {
    settings: {
        /** AWS Lambda function endpoint */
        lambdaEndpoint?: string;
        /** OAuth client ID */
        clientId?: string;
        /** OAuth client secret */
        clientSecret?: string;
        /** Login with Amazon endpoint */
        lwaEndpoint?: string;
    };
}

/**
 * Alexa Smart Home Skill Adapter
 */
export class AlexaAdapter extends BaseAdapter {
    readonly metadata = {
        id: 'alexa',
        name: 'Amazon Alexa',
        ecosystem: 'alexa' as const,
        version: '1.0.0',
    };

    constructor(config: AlexaConfig) {
        super(config);
        this.initializeCapabilityMappings();
    }

    protected initializeCapabilityMappings(): void {
        // Map capabilities to Alexa interfaces
        // https://developer.amazon.com/docs/device-apis/list-of-interfaces.html

        this.capabilityMappings.set('switch', {
            capability: 'switch',
            supported: true,
            ecosystemType: 'Alexa.PowerController',
        });

        this.capabilityMappings.set('light.onoff', {
            capability: 'light.onoff',
            supported: true,
            ecosystemType: 'Alexa.PowerController',
        });

        this.capabilityMappings.set('light.brightness', {
            capability: 'light.brightness',
            supported: true,
            ecosystemType: 'Alexa.BrightnessController',
        });

        this.capabilityMappings.set('light.color', {
            capability: 'light.color',
            supported: true,
            ecosystemType: 'Alexa.ColorController',
        });

        this.capabilityMappings.set('lock', {
            capability: 'lock',
            supported: true,
            ecosystemType: 'Alexa.LockController',
        });

        this.capabilityMappings.set('thermostat', {
            capability: 'thermostat',
            supported: true,
            ecosystemType: 'Alexa.ThermostatController',
        });

        this.capabilityMappings.set('motion', {
            capability: 'motion',
            supported: true,
            ecosystemType: 'Alexa.MotionSensor',
        });

        this.capabilityMappings.set('contact', {
            capability: 'contact',
            supported: true,
            ecosystemType: 'Alexa.ContactSensor',
        });

        this.capabilityMappings.set('doorbell', {
            capability: 'doorbell',
            supported: true,
            ecosystemType: 'Alexa.DoorbellEventSource',
        });

        this.capabilityMappings.set('camera.video', {
            capability: 'camera.video',
            supported: true,
            ecosystemType: 'Alexa.CameraStreamController',
        });

        this.capabilityMappings.set('alarm.panel', {
            capability: 'alarm.panel',
            supported: true,
            ecosystemType: 'Alexa.SecurityPanelController',
        });

        this.capabilityMappings.set('garage.door', {
            capability: 'garage.door',
            supported: true,
            ecosystemType: 'Alexa.ModeController',
        });
    }

    async init(): Promise<void> {
        this.logger.info('Initializing Alexa adapter...');

        // TODO: Setup OAuth server for account linking
        // TODO: Setup event gateway for proactive state updates

        this.setupEventListeners();

        EventBus.emit('adapter.connected', {
            adapterId: this.metadata.id,
            ecosystem: 'alexa'
        });

        this.logger.info('Alexa adapter initialized (stub)');
    }

    async exposeDevice(device: Device): Promise<void> {
        // TODO: Send AddOrUpdateReport to Alexa Event Gateway
        // This informs Alexa about the device

        this.exposedDevices.set(device.id, device);
        this.logger.info(`Exposed ${device.name} to Alexa`);
    }

    async unexposeDevice(deviceId: string): Promise<void> {
        // TODO: Send DeleteReport to Alexa Event Gateway

        this.exposedDevices.delete(deviceId);
        this.logger.info(`Removed device ${deviceId} from Alexa`);
    }

    async syncState(device: Device): Promise<void> {
        // TODO: Send ChangeReport to Alexa Event Gateway
        // This proactively updates Alexa about state changes

        this.logger.debug(`Syncing state for ${device.name} to Alexa`);
    }

    /**
     * Handle incoming Alexa directive
     * This would be called by the Lambda function
     */
    async handleAlexaDirective(directive: AlexaDirective): Promise<AlexaResponse> {
        const { namespace, name } = directive.header;
        const { endpointId } = directive.endpoint;

        this.logger.info(`Received Alexa directive: ${namespace}.${name} for ${endpointId}`);

        switch (namespace) {
            case 'Alexa.Discovery':
                return this.handleDiscovery();

            case 'Alexa.PowerController':
                return this.handlePowerController(directive);

            case 'Alexa.BrightnessController':
                return this.handleBrightnessController(directive);

            case 'Alexa.ThermostatController':
                return this.handleThermostatController(directive);

            default:
                return this.createErrorResponse('INVALID_DIRECTIVE', `Unknown namespace: ${namespace}`);
        }
    }

    private handleDiscovery(): AlexaResponse {
        const endpoints = Array.from(this.exposedDevices.values()).map(device => ({
            endpointId: device.id,
            manufacturerName: device.manufacturer,
            friendlyName: device.name,
            description: `${device.manufacturer} ${device.model}`,
            displayCategories: this.getDisplayCategories(device),
            capabilities: this.getAlexaCapabilities(device),
        }));

        return {
            event: {
                header: {
                    namespace: 'Alexa.Discovery',
                    name: 'Discover.Response',
                    payloadVersion: '3',
                    messageId: this.generateMessageId(),
                },
                payload: { endpoints },
            },
        };
    }

    private handlePowerController(directive: AlexaDirective): AlexaResponse {
        const { endpointId } = directive.endpoint;
        const { name } = directive.header;

        const targetState = name === 'TurnOn';

        // Determine capability based on device type
        const device = this.exposedDevices.get(endpointId);
        const capability = device?.capabilities.some(c => c.type.startsWith('light'))
            ? 'light.onoff'
            : 'switch';

        this.handleExternalCommand({
            deviceId: endpointId,
            capability,
            targetState,
            source: 'alexa',
        });

        return this.createStateResponse(endpointId);
    }

    private handleBrightnessController(directive: AlexaDirective): AlexaResponse {
        const { endpointId } = directive.endpoint;
        const { brightness } = directive.payload;

        this.handleExternalCommand({
            deviceId: endpointId,
            capability: 'light.brightness',
            targetState: brightness,
            source: 'alexa',
        });

        return this.createStateResponse(endpointId);
    }

    private handleThermostatController(directive: AlexaDirective): AlexaResponse {
        const { endpointId } = directive.endpoint;
        const targetSetpoint = directive.payload.targetSetpoint as { value: number } | undefined;

        this.handleExternalCommand({
            deviceId: endpointId,
            capability: 'thermostat',
            targetState: { targetTemperature: targetSetpoint?.value ?? 20 },
            source: 'alexa',
        });

        return this.createStateResponse(endpointId);
    }

    private getDisplayCategories(device: Device): string[] {
        const categories: string[] = [];

        for (const cap of device.capabilities) {
            switch (cap.type) {
                case 'light.onoff':
                case 'light.brightness':
                case 'light.color':
                    if (!categories.includes('LIGHT')) categories.push('LIGHT');
                    break;
                case 'switch':
                    categories.push('SWITCH');
                    break;
                case 'thermostat':
                    categories.push('THERMOSTAT');
                    break;
                case 'lock':
                    categories.push('SMARTLOCK');
                    break;
                case 'motion':
                    categories.push('MOTION_SENSOR');
                    break;
                case 'contact':
                    categories.push('CONTACT_SENSOR');
                    break;
                case 'doorbell':
                    categories.push('DOORBELL');
                    break;
                case 'camera.video':
                    categories.push('CAMERA');
                    break;
            }
        }

        return categories.length > 0 ? categories : ['OTHER'];
    }

    private getAlexaCapabilities(device: Device): unknown[] {
        const capabilities: unknown[] = [
            {
                type: 'AlexaInterface',
                interface: 'Alexa',
                version: '3',
            },
        ];

        for (const cap of device.capabilities) {
            const mapping = this.capabilityMappings.get(cap.type);
            if (mapping?.supported) {
                capabilities.push({
                    type: 'AlexaInterface',
                    interface: mapping.ecosystemType,
                    version: '3',
                    properties: {
                        supported: this.getPropertiesForCapability(cap.type),
                        proactivelyReported: true,
                        retrievable: true,
                    },
                });
            }
        }

        return capabilities;
    }

    private getPropertiesForCapability(capabilityType: CapabilityType): unknown[] {
        switch (capabilityType) {
            case 'switch':
            case 'light.onoff':
                return [{ name: 'powerState' }];
            case 'light.brightness':
                return [{ name: 'brightness' }];
            case 'light.color':
                return [{ name: 'color' }];
            case 'thermostat':
                return [{ name: 'targetSetpoint' }, { name: 'thermostatMode' }];
            case 'lock':
                return [{ name: 'lockState' }];
            case 'motion':
                return [{ name: 'detectionState' }];
            default:
                return [];
        }
    }

    private createStateResponse(endpointId: string): AlexaResponse {
        const device = this.exposedDevices.get(endpointId);

        return {
            event: {
                header: {
                    namespace: 'Alexa',
                    name: 'Response',
                    payloadVersion: '3',
                    messageId: this.generateMessageId(),
                },
                endpoint: { endpointId },
                payload: {},
            },
            context: {
                properties: device ? this.getStateProperties(device) : [],
            },
        };
    }

    private getStateProperties(device: Device): unknown[] {
        const properties: unknown[] = [];

        for (const cap of device.capabilities) {
            const state = device.state[cap.type];
            if (state === undefined) continue;

            switch (cap.type) {
                case 'switch':
                case 'light.onoff':
                    properties.push({
                        namespace: 'Alexa.PowerController',
                        name: 'powerState',
                        value: state ? 'ON' : 'OFF',
                        timeOfSample: new Date().toISOString(),
                        uncertaintyInMilliseconds: 0,
                    });
                    break;
                case 'light.brightness':
                    properties.push({
                        namespace: 'Alexa.BrightnessController',
                        name: 'brightness',
                        value: state,
                        timeOfSample: new Date().toISOString(),
                        uncertaintyInMilliseconds: 0,
                    });
                    break;
            }
        }

        return properties;
    }

    private createErrorResponse(type: string, message: string): AlexaResponse {
        return {
            event: {
                header: {
                    namespace: 'Alexa',
                    name: 'ErrorResponse',
                    payloadVersion: '3',
                    messageId: this.generateMessageId(),
                },
                payload: {
                    type,
                    message,
                },
            },
        };
    }

    private generateMessageId(): string {
        return `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    }
}

// Alexa directive types
interface AlexaDirective {
    header: {
        namespace: string;
        name: string;
        payloadVersion: string;
        messageId: string;
    };
    endpoint: {
        endpointId: string;
    };
    payload: Record<string, unknown>;
}

interface AlexaResponse {
    event: {
        header: {
            namespace: string;
            name: string;
            payloadVersion: string;
            messageId: string;
        };
        endpoint?: {
            endpointId: string;
        };
        payload: Record<string, unknown>;
    };
    context?: {
        properties: unknown[];
    };
}

export default AlexaAdapter;

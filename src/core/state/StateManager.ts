/**
 * SmartHomeOS - State Manager
 * 
 * Centralizes state synchronization and persistence.
 */

import { DeviceRegistry } from '../device/DeviceRegistry.js';
import { EventBus } from '../events/EventBus.js';
import { CapabilityState } from '../capability/Capability.js';
import { Logger } from '../../utils/Logger.js';

const logger = Logger.create('StateManager');

/**
 * State change request from adapters
 */
export interface StateChangeRequest {
    deviceId: string;
    capability: string;
    targetState: CapabilityState;
    source: 'homekit' | 'alexa' | 'google' | 'api' | 'plugin';
}

/**
 * State Manager handles bidirectional state synchronization
 */
class StateManagerImpl {
    private pendingChanges = new Map<string, StateChangeRequest>();

    constructor() {
        // Listen for external state change requests
        this.setupEventListeners();
    }

    private setupEventListeners(): void {
        // State changes from device registry are automatically handled
        EventBus.on('device.state.changed', (payload) => {
            logger.debug(`State changed: ${payload.deviceId}.${payload.capability}`);
        });
    }

    /**
     * Request a state change (from adapter or API)
     */
    async requestStateChange(request: StateChangeRequest): Promise<boolean> {
        const { deviceId, capability, targetState, source } = request;

        const device = DeviceRegistry.get(deviceId);
        if (!device) {
            logger.warn(`State change requested for unknown device: ${deviceId}`);
            return false;
        }

        const changeId = `${deviceId}:${capability}:${Date.now()}`;
        this.pendingChanges.set(changeId, request);

        try {
            // Update the registry (which will emit events)
            const success = DeviceRegistry.setState(deviceId, capability, targetState);

            if (success) {
                logger.info(`State change applied: ${device.name}.${capability} from ${source}`);
            }

            return success;
        } finally {
            this.pendingChanges.delete(changeId);
        }
    }

    /**
     * Get current state for a device
     */
    getState(deviceId: string, capability?: string): Record<string, CapabilityState> | CapabilityState | undefined {
        return DeviceRegistry.getState(deviceId, capability);
    }

    /**
     * Batch state update (for plugins syncing multiple values)
     */
    batchUpdate(deviceId: string, states: Record<string, CapabilityState>): boolean {
        const device = DeviceRegistry.get(deviceId);
        if (!device) {
            return false;
        }

        let allSuccess = true;
        for (const [capability, state] of Object.entries(states)) {
            if (!DeviceRegistry.setState(deviceId, capability, state)) {
                allSuccess = false;
            }
        }

        return allSuccess;
    }

    /**
     * Check if a state change is pending
     */
    hasPendingChange(deviceId: string, capability: string): boolean {
        for (const request of this.pendingChanges.values()) {
            if (request.deviceId === deviceId && request.capability === capability) {
                return true;
            }
        }
        return false;
    }
}

// Singleton instance
export const StateManager = new StateManagerImpl();

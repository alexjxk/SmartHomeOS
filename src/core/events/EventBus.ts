/**
 * SmartHomeOS - Event Bus
 * 
 * Central pub/sub event system for internal communication.
 * All components communicate through events, not direct calls.
 */

import EventEmitter from 'eventemitter3';
import { CapabilityState } from '../capability/Capability.js';

/**
 * Event types in the system
 */
export interface EventTypes {
    // Device events
    'device.registered': { deviceId: string; pluginId: string };
    'device.unregistered': { deviceId: string };
    'device.updated': { deviceId: string; changes: string[] };
    'device.online': { deviceId: string };
    'device.offline': { deviceId: string };
    'device.state.changed': {
        deviceId: string;
        capability: string;
        previousState: CapabilityState;
        newState: CapabilityState;
    };

    // Motion & Sensor events
    'motion.detected': { deviceId: string; zone?: string };
    'motion.cleared': { deviceId: string; zone?: string };
    'contact.opened': { deviceId: string };
    'contact.closed': { deviceId: string };
    'leak.detected': { deviceId: string };
    'smoke.detected': { deviceId: string };

    // Doorbell events
    'doorbell.pressed': { deviceId: string; timestamp: Date };
    'doorbell.answered': { deviceId: string };

    // Camera events
    'stream.started': { deviceId: string; streamId: string };
    'stream.stopped': { deviceId: string; streamId: string };
    'stream.error': { deviceId: string; streamId: string; error: string };
    'recording.started': { deviceId: string };
    'recording.stopped': { deviceId: string; clipPath?: string };

    // Security events
    'alarm.triggered': { deviceId: string; zone?: string };
    'alarm.armed': { deviceId: string; mode: string };
    'alarm.disarmed': { deviceId: string };
    'lock.locked': { deviceId: string };
    'lock.unlocked': { deviceId: string };
    'lock.jammed': { deviceId: string };

    // Garage events
    'garage.opened': { deviceId: string };
    'garage.closed': { deviceId: string };
    'garage.opening': { deviceId: string };
    'garage.closing': { deviceId: string };
    'garage.stopped': { deviceId: string };

    // Network events
    'network.issue': { type: string; message: string; severity: 'warning' | 'error' };
    'network.resolved': { type: string };

    // Plugin events
    'plugin.loaded': { pluginId: string };
    'plugin.unloaded': { pluginId: string };
    'plugin.error': { pluginId: string; error: string };

    // Adapter events
    'adapter.connected': { adapterId: string; ecosystem: string };
    'adapter.disconnected': { adapterId: string; ecosystem: string };
    'adapter.error': { adapterId: string; error: string };

    // AI events
    'ai.processing.started': { deviceId: string; type: string };
    'ai.processing.completed': { deviceId: string; type: string; result: unknown };
    'ai.processing.failed': { deviceId: string; type: string; error: string };

    // System events
    'system.startup': { timestamp: Date };
    'system.shutdown': { timestamp: Date };
    'system.error': { error: string; stack?: string };
}

export type EventName = keyof EventTypes;
export type EventPayload<T extends EventName> = EventTypes[T];

/**
 * Event handler function type
 */
export type EventHandler<T extends EventName> = (payload: EventPayload<T>) => void;

/**
 * Central Event Bus for the entire system
 */
class EventBusImpl {
    private emitter = new EventEmitter();
    private eventHistory: Array<{ event: EventName; payload: unknown; timestamp: Date }> = [];
    private maxHistory = 1000;

    /**
     * Subscribe to an event
     */
    on<T extends EventName>(event: T, handler: EventHandler<T>): void {
        this.emitter.on(event, handler as (...args: unknown[]) => void);
    }

    /**
     * Subscribe to an event once
     */
    once<T extends EventName>(event: T, handler: EventHandler<T>): void {
        this.emitter.once(event, handler as (...args: unknown[]) => void);
    }

    /**
     * Unsubscribe from an event
     */
    off<T extends EventName>(event: T, handler: EventHandler<T>): void {
        this.emitter.off(event, handler as (...args: unknown[]) => void);
    }

    /**
     * Emit an event
     */
    emit<T extends EventName>(event: T, payload: EventPayload<T>): void {
        // Store in history
        this.eventHistory.push({
            event,
            payload,
            timestamp: new Date(),
        });

        // Trim history if needed
        if (this.eventHistory.length > this.maxHistory) {
            this.eventHistory = this.eventHistory.slice(-this.maxHistory);
        }

        // Emit the event
        this.emitter.emit(event, payload);
    }

    /**
     * Get recent events, optionally filtered by type
     */
    getHistory(filter?: EventName[], limit = 100): Array<{ event: EventName; payload: unknown; timestamp: Date }> {
        let history = this.eventHistory;

        if (filter && filter.length > 0) {
            history = history.filter(h => filter.includes(h.event));
        }

        return history.slice(-limit);
    }

    /**
     * Clear all listeners
     */
    removeAllListeners(): void {
        this.emitter.removeAllListeners();
    }

    /**
     * Get listener count for an event
     */
    listenerCount(event: EventName): number {
        return this.emitter.listenerCount(event);
    }
}

// Singleton instance
export const EventBus = new EventBusImpl();

// Export for testing
export { EventBusImpl };

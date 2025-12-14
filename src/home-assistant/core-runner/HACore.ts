/**
 * SmartHomeOS - Home Assistant Core Runner
 * 
 * Embeds a lightweight Home Assistant Core runtime.
 * Used only as device driver - no automations or UI.
 */

import { EventEmitter } from 'events';
import { Logger } from '../../utils/Logger.js';
import { EventBus } from '../../core/events/EventBus.js';

const logger = Logger.create('HACore');

export interface HAConfig {
    /** Path to Home Assistant configuration */
    configPath?: string;

    /** Integrations to load */
    integrations?: string[];

    /** HA API port (if running externally) */
    apiPort?: number;

    /** Use external HA instance instead of embedded */
    useExternal?: boolean;

    /** External HA URL */
    externalUrl?: string;

    /** Long-lived access token for external HA */
    accessToken?: string;
}

export interface HAEntity {
    entity_id: string;
    state: string;
    attributes: Record<string, unknown>;
    last_changed: string;
    last_updated: string;
}

export interface HAStateChange {
    entity_id: string;
    old_state: HAEntity | null;
    new_state: HAEntity | null;
}

/**
 * Home Assistant Core Runner
 * 
 * Can either embed HA Core or connect to external instance.
 */
class HACoreImpl extends EventEmitter {
    private config: HAConfig = {};
    private entities = new Map<string, HAEntity>();
    private wsConnection?: WebSocket;
    private messageId = 1;
    private subscriptionId?: number;
    private reconnectTimer?: NodeJS.Timeout;
    private batchedUpdates: HAStateChange[] = [];
    private batchTimer?: NodeJS.Timeout;
    private readonly BATCH_INTERVAL = 100; // 100ms batching

    async init(config: HAConfig): Promise<void> {
        this.config = config;

        if (config.useExternal && config.externalUrl && config.accessToken) {
            logger.info('Connecting to external Home Assistant instance...');
            await this.connectExternal();
        } else {
            logger.info('Home Assistant embedded mode not yet implemented');
            logger.info('Please configure an external Home Assistant instance');
            // TODO: Implement embedded HA Core
            // This would spawn a Python subprocess running HA Core
        }
    }

    private async connectExternal(): Promise<void> {
        const wsUrl = this.config.externalUrl!
            .replace('http://', 'ws://')
            .replace('https://', 'wss://')
            + '/api/websocket';

        logger.info(`Connecting to HA WebSocket: ${wsUrl}`);

        // TODO: Implement actual WebSocket connection
        // For now, this is a stub

        // In production:
        // this.wsConnection = new WebSocket(wsUrl);
        // this.wsConnection.on('open', () => this.handleOpen());
        // this.wsConnection.on('message', (data) => this.handleMessage(data));
        // this.wsConnection.on('close', () => this.handleClose());
        // this.wsConnection.on('error', (error) => this.handleError(error));

        logger.info('Home Assistant connection established (stub)');
    }

    private handleOpen(): void {
        logger.info('WebSocket connected to Home Assistant');
        // Send auth message
        this.sendMessage({
            type: 'auth',
            access_token: this.config.accessToken,
        });
    }

    private handleMessage(data: string): void {
        const message = JSON.parse(data);

        switch (message.type) {
            case 'auth_ok':
                logger.info('Authenticated with Home Assistant');
                this.subscribeToEvents();
                this.fetchAllStates();
                break;

            case 'auth_invalid':
                logger.error('Home Assistant authentication failed');
                break;

            case 'result':
                this.handleResult(message);
                break;

            case 'event':
                this.handleEvent(message);
                break;
        }
    }

    private handleClose(): void {
        logger.warn('WebSocket disconnected from Home Assistant');
        this.scheduleReconnect();
    }

    private handleError(error: Error): void {
        logger.error('Home Assistant WebSocket error', error);
    }

    private scheduleReconnect(): void {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
        }

        this.reconnectTimer = setTimeout(() => {
            logger.info('Attempting to reconnect to Home Assistant...');
            this.connectExternal();
        }, 5000);
    }

    private sendMessage(message: Record<string, unknown>): void {
        if (!this.wsConnection) return;

        const msg = { ...message, id: this.messageId++ };
        // this.wsConnection.send(JSON.stringify(msg));
    }

    private subscribeToEvents(): void {
        this.sendMessage({
            type: 'subscribe_events',
            event_type: 'state_changed',
        });
    }

    private async fetchAllStates(): Promise<void> {
        this.sendMessage({
            type: 'get_states',
        });
    }

    private handleResult(message: { id: number; success: boolean; result?: unknown }): void {
        if (!message.success) return;

        // Handle get_states result
        if (Array.isArray(message.result)) {
            for (const entity of message.result as HAEntity[]) {
                this.entities.set(entity.entity_id, entity);
            }
            logger.info(`Loaded ${this.entities.size} entities from Home Assistant`);
            this.emit('states_loaded', Array.from(this.entities.values()));
        }
    }

    private handleEvent(message: { event: { data: HAStateChange } }): void {
        const stateChange = message.event.data;

        // Update local cache
        if (stateChange.new_state) {
            this.entities.set(stateChange.entity_id, stateChange.new_state);
        } else {
            this.entities.delete(stateChange.entity_id);
        }

        // Batch updates for performance
        this.batchedUpdates.push(stateChange);

        if (!this.batchTimer) {
            this.batchTimer = setTimeout(() => {
                this.processBatchedUpdates();
                this.batchTimer = undefined;
            }, this.BATCH_INTERVAL);
        }
    }

    private processBatchedUpdates(): void {
        const updates = this.batchedUpdates;
        this.batchedUpdates = [];

        for (const change of updates) {
            this.emit('state_changed', change);
        }
    }

    /**
     * Get all entities
     */
    getEntities(): HAEntity[] {
        return Array.from(this.entities.values());
    }

    /**
     * Get entity by ID
     */
    getEntity(entityId: string): HAEntity | undefined {
        return this.entities.get(entityId);
    }

    /**
     * Get entities by domain
     */
    getEntitiesByDomain(domain: string): HAEntity[] {
        return Array.from(this.entities.values())
            .filter(e => e.entity_id.startsWith(`${domain}.`));
    }

    /**
     * Call a Home Assistant service
     */
    async callService(domain: string, service: string, data?: Record<string, unknown>): Promise<void> {
        logger.debug(`Calling HA service: ${domain}.${service}`);

        this.sendMessage({
            type: 'call_service',
            domain,
            service,
            service_data: data,
        });
    }

    /**
     * Shutdown the HA connection
     */
    async shutdown(): Promise<void> {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
        }
        if (this.batchTimer) {
            clearTimeout(this.batchTimer);
        }
        if (this.wsConnection) {
            // this.wsConnection.close();
        }
        logger.info('Home Assistant runner shut down');
    }
}

// Singleton instance
export const HACore = new HACoreImpl();

/**
 * SmartHomeOS - AI Service Client
 * 
 * Client for the Python AI microservice.
 * Handles event-triggered AI processing.
 */

import { EventEmitter } from 'events';
import { Logger } from '../utils/Logger.js';
import { EventBus } from '../core/events/EventBus.js';

const logger = Logger.create('AIService');

/**
 * AI processing types
 */
export type AIProcessingType =
    | 'upscale'        // ESRGAN/Real-ESRGAN upscaling
    | 'denoise'        // Low-light noise reduction
    | 'sharpen'        // Object-aware sharpening
    | 'smart_crop'     // Smart cropping for notifications
    | 'detect';        // Object detection

/**
 * AI processing request
 */
export interface AIRequest {
    type: AIProcessingType;
    deviceId: string;
    inputPath: string;
    options?: Record<string, unknown>;
}

/**
 * AI processing result
 */
export interface AIResult {
    type: AIProcessingType;
    deviceId: string;
    outputPath: string;
    processingTimeMs: number;
    metadata?: Record<string, unknown>;
}

/**
 * AI Service configuration
 */
export interface AIServiceConfig {
    /** Python service URL */
    serviceUrl?: string;

    /** Enable GPU acceleration */
    useGPU?: boolean;

    /** Maximum concurrent requests */
    maxConcurrent?: number;

    /** Request timeout in ms */
    timeout?: number;
}

/**
 * AI Service Client
 */
class AIServiceImpl extends EventEmitter {
    private config: AIServiceConfig = {
        serviceUrl: 'http://localhost:5000',
        useGPU: true,
        maxConcurrent: 2,
        timeout: 30000,
    };

    private pendingRequests = new Map<string, AIRequest>();
    private processing = new Set<string>();
    private initialized = false;

    async init(config?: Partial<AIServiceConfig>): Promise<void> {
        this.config = { ...this.config, ...config };

        logger.info('Initializing AI Service client...');

        // Check if AI service is available
        const available = await this.checkServiceHealth();

        if (available) {
            logger.info('AI Service connected');
            this.setupEventTriggers();
            this.initialized = true;
        } else {
            logger.warn('AI Service not available - AI features disabled');
        }
    }

    /**
     * Check if the AI service is healthy
     */
    private async checkServiceHealth(): Promise<boolean> {
        try {
            const response = await fetch(`${this.config.serviceUrl}/health`, {
                method: 'GET',
                signal: AbortSignal.timeout(5000),
            });

            return response.ok;
        } catch {
            return false;
        }
    }

    /**
     * Setup event triggers for AI processing
     */
    private setupEventTriggers(): void {
        // Motion events trigger snapshot upscaling
        EventBus.on('motion.detected', async (payload) => {
            logger.debug(`Motion detected on ${payload.deviceId}, queuing AI processing`);
            // Queue snapshot processing
            this.queueProcessing({
                type: 'upscale',
                deviceId: payload.deviceId,
                inputPath: '', // Would be populated with actual snapshot path
            });
        });

        // Doorbell events trigger smart crop
        EventBus.on('doorbell.pressed', async (payload) => {
            logger.debug(`Doorbell pressed on ${payload.deviceId}, queuing smart crop`);
            this.queueProcessing({
                type: 'smart_crop',
                deviceId: payload.deviceId,
                inputPath: '',
                options: { focusOn: ['person', 'package'] },
            });
        });
    }

    /**
     * Queue an AI processing request
     */
    async queueProcessing(request: AIRequest): Promise<string> {
        if (!this.initialized) {
            throw new Error('AI Service not initialized');
        }

        const requestId = `${request.deviceId}-${request.type}-${Date.now()}`;
        this.pendingRequests.set(requestId, request);

        // Process if under limit
        if (this.processing.size < (this.config.maxConcurrent ?? 2)) {
            this.processNext();
        }

        return requestId;
    }

    /**
     * Process next request in queue
     */
    private async processNext(): Promise<void> {
        if (this.processing.size >= (this.config.maxConcurrent ?? 2)) {
            return;
        }

        const [requestId, request] = this.pendingRequests.entries().next().value ?? [];
        if (!requestId || !request) {
            return;
        }

        this.pendingRequests.delete(requestId);
        this.processing.add(requestId);

        EventBus.emit('ai.processing.started', {
            deviceId: request.deviceId,
            type: request.type,
        });

        try {
            const result = await this.sendToService(request);

            EventBus.emit('ai.processing.completed', {
                deviceId: request.deviceId,
                type: request.type,
                result,
            });

            this.emit('completed', { requestId, result });

        } catch (error) {
            EventBus.emit('ai.processing.failed', {
                deviceId: request.deviceId,
                type: request.type,
                error: (error as Error).message,
            });

            this.emit('failed', { requestId, error });

        } finally {
            this.processing.delete(requestId);
            this.processNext();
        }
    }

    /**
     * Send request to AI service
     */
    private async sendToService(request: AIRequest): Promise<AIResult> {
        const startTime = Date.now();

        const response = await fetch(`${this.config.serviceUrl}/process`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                type: request.type,
                input_path: request.inputPath,
                options: request.options,
                use_gpu: this.config.useGPU,
            }),
            signal: AbortSignal.timeout(this.config.timeout ?? 30000),
        });

        if (!response.ok) {
            throw new Error(`AI service error: ${response.statusText}`);
        }

        const data = await response.json() as { output_path: string; metadata?: Record<string, unknown> };

        return {
            type: request.type,
            deviceId: request.deviceId,
            outputPath: data.output_path,
            processingTimeMs: Date.now() - startTime,
            metadata: data.metadata,
        };
    }

    /**
     * Process an image synchronously
     */
    async processImage(
        type: AIProcessingType,
        imagePath: string,
        options?: Record<string, unknown>
    ): Promise<AIResult> {
        if (!this.initialized) {
            throw new Error('AI Service not initialized');
        }

        return this.sendToService({
            type,
            deviceId: 'manual',
            inputPath: imagePath,
            options,
        });
    }

    /**
     * Upscale an image using Real-ESRGAN
     */
    async upscale(imagePath: string, scale = 4): Promise<AIResult> {
        return this.processImage('upscale', imagePath, { scale });
    }

    /**
     * Denoise a low-light image
     */
    async denoise(imagePath: string): Promise<AIResult> {
        return this.processImage('denoise', imagePath);
    }

    /**
     * Smart crop an image for notifications
     */
    async smartCrop(imagePath: string, focusOn: string[] = ['person']): Promise<AIResult> {
        return this.processImage('smart_crop', imagePath, { focusOn });
    }

    /**
     * Detect objects in image
     */
    async detect(imagePath: string): Promise<AIResult> {
        return this.processImage('detect', imagePath);
    }

    /**
     * Get service status
     */
    getStatus(): { available: boolean; pendingCount: number; processingCount: number } {
        return {
            available: this.initialized,
            pendingCount: this.pendingRequests.size,
            processingCount: this.processing.size,
        };
    }
}

// Singleton instance
export const AIService = new AIServiceImpl();

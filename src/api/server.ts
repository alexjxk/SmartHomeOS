/**
 * SmartHomeOS - REST API Server
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { DeviceRegistry } from '../core/device/DeviceRegistry.js';
import { StateManager } from '../core/state/StateManager.js';
import { EventBus } from '../core/events/EventBus.js';
import { PluginLoader } from '../plugins/PluginLoader.js';
import { AdapterLoader } from '../adapters/AdapterLoader.js';
import { VideoEngine } from '../video/VideoEngine.js';
import { NetworkDiagnostics } from '../network/NetworkDiagnostics.js';
import { AIService } from '../ai/AIService.js';
import { Logger } from '../utils/Logger.js';

const logger = Logger.create('API');

/**
 * Create and configure Express app
 */
export function createAPIServer(port = 3001) {
    const app = express();

    // Middleware
    app.use(cors());
    app.use(express.json());

    // Request logging
    app.use((req: Request, _res: Response, next: NextFunction) => {
        logger.debug(`${req.method} ${req.path}`);
        next();
    });

    // ============ Device Endpoints ============

    /**
     * Get all devices
     */
    app.get('/api/devices', (_req: Request, res: Response) => {
        const devices = DeviceRegistry.getAll();
        res.json(devices);
    });

    /**
     * Get device by ID
     */
    app.get('/api/devices/:id', (req: Request, res: Response) => {
        const device = DeviceRegistry.get(req.params.id);
        if (!device) {
            res.status(404).json({ error: 'Device not found' });
            return;
        }
        res.json(device);
    });

    /**
     * Update device
     */
    app.patch('/api/devices/:id', (req: Request, res: Response) => {
        const device = DeviceRegistry.update(req.params.id, req.body);
        if (!device) {
            res.status(404).json({ error: 'Device not found' });
            return;
        }
        res.json(device);
    });

    /**
     * Update device state
     */
    app.post('/api/devices/:id/state', async (req: Request, res: Response) => {
        const { capability, state } = req.body;

        const success = await StateManager.requestStateChange({
            deviceId: req.params.id,
            capability,
            targetState: state,
            source: 'api',
        });

        if (!success) {
            res.status(400).json({ error: 'Failed to update state' });
            return;
        }

        res.json({ success: true });
    });

    /**
     * Update device exposure
     */
    app.post('/api/devices/:id/exposure', (req: Request, res: Response) => {
        const device = DeviceRegistry.update(req.params.id, {
            exposure: req.body,
        });

        if (!device) {
            res.status(404).json({ error: 'Device not found' });
            return;
        }

        res.json({ success: true, exposure: device.exposure });
    });

    // ============ Plugin Endpoints ============

    /**
     * Get all plugins
     */
    app.get('/api/plugins', (_req: Request, res: Response) => {
        const plugins = PluginLoader.getPluginList();
        res.json(plugins);
    });

    /**
     * Refresh plugin state
     */
    app.post('/api/plugins/:id/refresh', async (req: Request, res: Response) => {
        try {
            await PluginLoader.refreshStates(req.params.id);
            res.json({ success: true });
        } catch (error) {
            res.status(500).json({ error: (error as Error).message });
        }
    });

    // ============ Adapter Endpoints ============

    /**
     * Get all adapters
     */
    app.get('/api/adapters', (_req: Request, res: Response) => {
        const adapters = AdapterLoader.getAdapterList();
        res.json(adapters);
    });

    // ============ Video Endpoints ============

    /**
     * Get video engine status
     */
    app.get('/api/video/status', (_req: Request, res: Response) => {
        const hardware = VideoEngine.getHardwareInfo();
        const sessions = VideoEngine.getActiveSessions();

        res.json({
            encoder: hardware.encoder,
            decoder: hardware.decoder,
            activeSessions: sessions.length,
        });
    });

    // ============ Network Endpoints ============

    /**
     * Get network diagnostics
     */
    app.get('/api/network/diagnostics', (_req: Request, res: Response) => {
        const issues = NetworkDiagnostics.getActiveIssues();
        res.json(issues);
    });

    /**
     * Run network diagnostics
     */
    app.post('/api/network/diagnostics/run', async (_req: Request, res: Response) => {
        const issues = await NetworkDiagnostics.runAllChecks();
        res.json(issues);
    });

    // ============ AI Endpoints ============

    /**
     * Get AI service status
     */
    app.get('/api/ai/status', (_req: Request, res: Response) => {
        const status = AIService.getStatus();
        res.json(status);
    });

    // ============ Events Endpoints ============

    /**
     * Get recent events
     */
    app.get('/api/events', (req: Request, res: Response) => {
        const limit = parseInt(req.query.limit as string) || 100;
        const filter = req.query.filter as string | undefined;

        const filterTypes = filter?.split(',') as any[];
        const events = EventBus.getHistory(filterTypes, limit);

        res.json(events);
    });

    // ============ System Endpoints ============

    /**
     * Get system status
     */
    app.get('/api/system/status', (_req: Request, res: Response) => {
        res.json({
            status: 'running',
            devices: DeviceRegistry.count,
            plugins: PluginLoader.getPluginList().length,
            adapters: AdapterLoader.getAdapterList().length,
            video: VideoEngine.getHardwareInfo(),
            ai: AIService.getStatus(),
            networkIssues: NetworkDiagnostics.getActiveIssues().length,
        });
    });

    // Error handler
    app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
        logger.error('API error', err);
        res.status(500).json({ error: err.message });
    });

    // Start server
    const server = app.listen(port, () => {
        logger.info(`API server listening on port ${port}`);
    });

    return { app, server };
}

export default createAPIServer;

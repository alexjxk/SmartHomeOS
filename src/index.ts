/**
 * SmartHomeOS - Main Entry Point
 */

import 'dotenv/config';
import { EventBus } from './core/events/EventBus.js';
import { DeviceRegistry } from './core/device/DeviceRegistry.js';
import { PluginLoader } from './plugins/PluginLoader.js';
import { AdapterLoader } from './adapters/AdapterLoader.js';
import { VideoEngine } from './video/VideoEngine.js';
import { NetworkDiagnostics } from './network/NetworkDiagnostics.js';
import { HACore } from './home-assistant/core-runner/HACore.js';
import { HomebridgePluginLoader } from './homebridge-compat/plugin-loader/HomebridgePluginLoader.js';
import { Logger } from './utils/Logger.js';

// Import plugins
import { EufyPlugin } from './plugins/eufy/index.js';
import { TuyaPlugin } from './plugins/tuya/index.js';
import { MerossPlugin } from './plugins/meross/index.js';
import { AlarmComPlugin } from './plugins/alarm-com/index.js';
import { FireTVPlugin } from './plugins/fire-tv/index.js';
import { NestPlugin } from './plugins/nest/index.js';

// Import adapters
import { HomeKitAdapter } from './adapters/homekit/index.js';
import { AlexaAdapter } from './adapters/alexa/index.js';
import { GoogleHomeAdapter } from './adapters/google-home/index.js';

const logger = Logger.create('SmartHomeOS');

/**
 * SmartHomeOS Main Application
 */
class SmartHomeOS {
    private shuttingDown = false;

    async start(): Promise<void> {
        logger.info('Starting SmartHomeOS...');

        EventBus.emit('system.startup', { timestamp: new Date() });

        // Initialize core services
        await this.initializeCore();

        // Load plugins
        await this.loadPlugins();

        // Load adapters
        await this.loadAdapters();

        // Setup shutdown handlers
        this.setupShutdownHandlers();

        logger.info('SmartHomeOS started successfully!');
        logger.info(`Devices registered: ${DeviceRegistry.count}`);
    }

    private async initializeCore(): Promise<void> {
        logger.info('Initializing core services...');

        // Initialize video engine
        await VideoEngine.init({
            detectHardware: true,
            prebufferDuration: 5,
        });

        // Initialize network diagnostics
        await NetworkDiagnostics.init({
            enablePeriodicChecks: true,
            checkInterval: 60,
        });

        // Check for network issues
        const issues = await NetworkDiagnostics.runAllChecks();
        if (issues.length > 0) {
            logger.warn(`Found ${issues.length} network issue(s):`);
            for (const issue of issues) {
                logger.warn(`  - ${issue.message}`);
            }
        }
    }

    private async loadPlugins(): Promise<void> {
        logger.info('Loading plugins...');

        // TODO: Load plugin configuration from config file
        // For now, plugins are loaded with default/disabled configs

        const pluginConfigs = {
            eufy: {
                enabled: false,
                settings: { pollingInterval: 30, enableP2P: true },
                credentials: { username: '', password: '' },
            },
            tuya: {
                enabled: false,
                settings: { pollingInterval: 30, preferLocal: true, region: 'us' as const },
                credentials: { accessId: '', accessKey: '' },
            },
            meross: {
                enabled: false,
                settings: { pollingInterval: 10 },
                credentials: { email: '', password: '' },
            },
            'alarm-com': {
                enabled: false,
                settings: { pollingInterval: 30 },
                credentials: { username: '', password: '' },
            },
            'fire-tv': {
                enabled: false,
                settings: { devices: [] },
            },
            nest: {
                enabled: false,
                settings: { pollingInterval: 60 },
                credentials: { refreshToken: '', projectId: '', clientId: '', clientSecret: '' },
            },
        };

        // Load each plugin
        const plugins = [
            { Class: EufyPlugin, config: pluginConfigs.eufy },
            { Class: TuyaPlugin, config: pluginConfigs.tuya },
            { Class: MerossPlugin, config: pluginConfigs.meross },
            { Class: AlarmComPlugin, config: pluginConfigs['alarm-com'] },
            { Class: FireTVPlugin, config: pluginConfigs['fire-tv'] },
            { Class: NestPlugin, config: pluginConfigs.nest },
        ];

        for (const { Class, config } of plugins) {
            try {
                await PluginLoader.loadPlugin(Class as any, config);
            } catch (error) {
                logger.error(`Failed to load plugin`, error as Error);
            }
        }
    }

    private async loadAdapters(): Promise<void> {
        logger.info('Loading adapters...');

        // TODO: Load adapter configuration from config file

        const adapterConfigs = {
            homekit: {
                enabled: true,
                settings: {
                    bridgeName: 'SmartHomeOS',
                    pinCode: '031-45-154',
                    port: 51826,
                    username: '17:51:07:F4:BC:8A',
                },
            },
            alexa: {
                enabled: false,
                settings: {},
            },
            'google-home': {
                enabled: false,
                settings: {},
            },
        };

        // Load HomeKit adapter
        try {
            await AdapterLoader.loadAdapter(HomeKitAdapter as any, adapterConfigs.homekit);
        } catch (error) {
            logger.error('Failed to load HomeKit adapter', error as Error);
        }

        // Load Alexa adapter (disabled by default)
        try {
            await AdapterLoader.loadAdapter(AlexaAdapter as any, adapterConfigs.alexa);
        } catch (error) {
            logger.error('Failed to load Alexa adapter', error as Error);
        }

        // Load Google Home adapter (disabled by default)
        try {
            await AdapterLoader.loadAdapter(GoogleHomeAdapter as any, adapterConfigs['google-home']);
        } catch (error) {
            logger.error('Failed to load Google Home adapter', error as Error);
        }
    }

    private setupShutdownHandlers(): void {
        const shutdown = async (signal: string) => {
            if (this.shuttingDown) return;
            this.shuttingDown = true;

            logger.info(`Received ${signal}, shutting down...`);

            EventBus.emit('system.shutdown', { timestamp: new Date() });

            try {
                // Stop adapters
                await AdapterLoader.shutdown();

                // Stop plugins
                await PluginLoader.shutdown();

                // Stop video engine
                await VideoEngine.shutdown();

                // Stop Home Assistant
                await HACore.shutdown();

                // Stop network diagnostics
                NetworkDiagnostics.shutdown();

                logger.info('SmartHomeOS shut down gracefully');
                process.exit(0);
            } catch (error) {
                logger.error('Error during shutdown', error as Error);
                process.exit(1);
            }
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
    }
}

// Start application
const app = new SmartHomeOS();
app.start().catch((error) => {
    logger.error('Failed to start SmartHomeOS', error);
    process.exit(1);
});

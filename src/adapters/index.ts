/**
 * SmartHomeOS Adapters Exports
 */

export {
    Adapter,
    BaseAdapter,
    AdapterConfig,
    AdapterMetadata,
    EcosystemType,
    ExternalCommand,
    CapabilityMapping,
} from './AdapterInterface.js';

export { AdapterLoader } from './AdapterLoader.js';

// Ecosystem adapters
export { HomeKitAdapter, HomeKitConfig } from './homekit/index.js';
export { AlexaAdapter, AlexaConfig } from './alexa/index.js';
export { GoogleHomeAdapter, GoogleHomeConfig } from './google-home/index.js';

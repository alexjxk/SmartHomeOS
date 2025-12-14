/**
 * SmartHomeOS - Network Diagnostics
 * 
 * Automatic detection of network issues that affect smart home operation.
 */

import { EventEmitter } from 'events';
import * as dgram from 'dgram';
import * as dns from 'dns';
import { Logger } from '../utils/Logger.js';
import { EventBus } from '../core/events/EventBus.js';

const logger = Logger.create('NetworkDiagnostics');

/**
 * Network issue types
 */
export type NetworkIssueType =
    | 'mdns_blocked'
    | 'multicast_disabled'
    | 'igmp_snooping'
    | 'client_isolation'
    | 'ip_change'
    | 'dns_failure'
    | 'gateway_unreachable';

/**
 * Network issue severity
 */
export type NetworkIssueSeverity = 'info' | 'warning' | 'error';

/**
 * Network issue
 */
export interface NetworkIssue {
    type: NetworkIssueType;
    message: string;
    severity: NetworkIssueSeverity;
    details?: string;
    resolution?: string;
    timestamp: Date;
    resolved: boolean;
}

/**
 * Network diagnostics configuration
 */
export interface NetworkDiagnosticsConfig {
    /** Enable periodic checks */
    enablePeriodicChecks?: boolean;

    /** Check interval in seconds */
    checkInterval?: number;

    /** mDNS test hostname */
    mdnsTestHost?: string;
}

/**
 * Network Diagnostics Service
 */
class NetworkDiagnosticsImpl extends EventEmitter {
    private config: NetworkDiagnosticsConfig = {
        enablePeriodicChecks: true,
        checkInterval: 60,
        mdnsTestHost: '_hap._tcp.local',
    };

    private issues = new Map<NetworkIssueType, NetworkIssue>();
    private checkTimer?: NodeJS.Timeout;
    private lastKnownIp?: string;

    async init(config?: Partial<NetworkDiagnosticsConfig>): Promise<void> {
        this.config = { ...this.config, ...config };

        logger.info('Initializing Network Diagnostics...');

        // Run initial check
        await this.runAllChecks();

        // Start periodic checks if enabled
        if (this.config.enablePeriodicChecks) {
            this.startPeriodicChecks();
        }

        logger.info('Network Diagnostics initialized');
    }

    /**
     * Run all diagnostic checks
     */
    async runAllChecks(): Promise<NetworkIssue[]> {
        logger.info('Running network diagnostics...');

        const checks = [
            this.checkMdns(),
            this.checkMulticast(),
            this.checkDns(),
            this.checkIpChange(),
        ];

        await Promise.all(checks);

        return this.getActiveIssues();
    }

    /**
     * Check mDNS/Bonjour availability
     */
    private async checkMdns(): Promise<void> {
        try {
            // Try to create a multicast socket on mDNS port
            const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

            await new Promise<void>((resolve, reject) => {
                socket.on('error', (err) => {
                    reject(err);
                });

                socket.bind(5353, '0.0.0.0', () => {
                    socket.addMembership('224.0.0.251');
                    resolve();
                });

                setTimeout(() => reject(new Error('Timeout')), 5000);
            });

            socket.close();
            this.resolveIssue('mdns_blocked');

        } catch (error) {
            this.reportIssue({
                type: 'mdns_blocked',
                message: 'mDNS/Bonjour appears to be blocked',
                severity: 'error',
                details: 'Unable to bind to mDNS port 5353 or join multicast group',
                resolution: 'Check your firewall settings and ensure mDNS traffic is allowed. If using a managed switch, enable mDNS/Bonjour forwarding.',
                timestamp: new Date(),
                resolved: false,
            });
        }
    }

    /**
     * Check multicast functionality
     */
    private async checkMulticast(): Promise<void> {
        try {
            const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

            await new Promise<void>((resolve, reject) => {
                socket.on('error', (err) => reject(err));

                socket.bind(() => {
                    try {
                        // Test multicast
                        socket.setMulticastTTL(1);
                        socket.setBroadcast(true);
                        resolve();
                    } catch (err) {
                        reject(err);
                    }
                });

                setTimeout(() => reject(new Error('Timeout')), 3000);
            });

            socket.close();
            this.resolveIssue('multicast_disabled');

        } catch (error) {
            this.reportIssue({
                type: 'multicast_disabled',
                message: 'Multicast may be disabled on your network',
                severity: 'warning',
                details: 'Unable to enable multicast on network socket',
                resolution: 'Enable multicast on your router. For enterprise networks, enable IGMP snooping with proper configuration.',
                timestamp: new Date(),
                resolved: false,
            });
        }
    }

    /**
     * Check DNS resolution
     */
    private async checkDns(): Promise<void> {
        try {
            await new Promise<void>((resolve, reject) => {
                dns.resolve4('google.com', (err) => {
                    if (err) reject(err);
                    else resolve();
                });
            });

            this.resolveIssue('dns_failure');

        } catch (error) {
            this.reportIssue({
                type: 'dns_failure',
                message: 'DNS resolution is failing',
                severity: 'error',
                details: 'Unable to resolve external hostnames',
                resolution: 'Check your DNS server settings and network connectivity.',
                timestamp: new Date(),
                resolved: false,
            });
        }
    }

    /**
     * Check for IP address changes
     */
    private async checkIpChange(): Promise<void> {
        try {
            const os = await import('os');
            const interfaces = os.networkInterfaces();

            let currentIp: string | undefined;

            for (const name of Object.keys(interfaces)) {
                const netInterface = interfaces[name];
                if (!netInterface) continue;

                for (const net of netInterface) {
                    if (net.family === 'IPv4' && !net.internal) {
                        currentIp = net.address;
                        break;
                    }
                }
                if (currentIp) break;
            }

            if (this.lastKnownIp && currentIp && this.lastKnownIp !== currentIp) {
                this.reportIssue({
                    type: 'ip_change',
                    message: 'Server IP address has changed',
                    severity: 'warning',
                    details: `IP changed from ${this.lastKnownIp} to ${currentIp}`,
                    resolution: 'Consider assigning a static IP or DHCP reservation to this server. HomeKit pairings may need to be reset.',
                    timestamp: new Date(),
                    resolved: false,
                });
            }

            this.lastKnownIp = currentIp;

        } catch (error) {
            logger.warn('Failed to check IP address', { error: (error as Error).message });
        }
    }

    /**
     * Report a network issue
     */
    private reportIssue(issue: NetworkIssue): void {
        const existing = this.issues.get(issue.type);

        // Only emit if new issue or was previously resolved
        if (!existing || existing.resolved) {
            this.issues.set(issue.type, issue);

            logger.warn(`Network issue detected: ${issue.message}`);

            EventBus.emit('network.issue', {
                type: issue.type,
                message: issue.message,
                severity: issue.severity as 'warning' | 'error',
            });

            this.emit('issue', issue);
        }
    }

    /**
     * Resolve an issue
     */
    private resolveIssue(type: NetworkIssueType): void {
        const issue = this.issues.get(type);
        if (issue && !issue.resolved) {
            issue.resolved = true;

            logger.info(`Network issue resolved: ${type}`);

            EventBus.emit('network.resolved', { type });
            this.emit('resolved', type);
        }
    }

    /**
     * Get all active issues
     */
    getActiveIssues(): NetworkIssue[] {
        return Array.from(this.issues.values()).filter(i => !i.resolved);
    }

    /**
     * Get all issues including resolved
     */
    getAllIssues(): NetworkIssue[] {
        return Array.from(this.issues.values());
    }

    /**
     * Get human-readable issue summaries
     */
    getIssueSummaries(): Array<{ type: NetworkIssueType; message: string; resolution: string | undefined }> {
        return this.getActiveIssues().map(issue => ({
            type: issue.type,
            message: issue.message,
            resolution: issue.resolution,
        }));
    }

    /**
     * Start periodic health checks
     */
    private startPeriodicChecks(): void {
        const interval = (this.config.checkInterval ?? 60) * 1000;

        this.checkTimer = setInterval(async () => {
            await this.runAllChecks();
        }, interval);
    }

    /**
     * Stop periodic checks
     */
    stopPeriodicChecks(): void {
        if (this.checkTimer) {
            clearInterval(this.checkTimer);
            this.checkTimer = undefined;
        }
    }

    /**
     * Shutdown
     */
    shutdown(): void {
        this.stopPeriodicChecks();
        logger.info('Network Diagnostics shut down');
    }
}

// Singleton instance
export const NetworkDiagnostics = new NetworkDiagnosticsImpl();

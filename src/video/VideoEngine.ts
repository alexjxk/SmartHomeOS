/**
 * SmartHomeOS - Video Engine
 * 
 * Unified video processing with hardware acceleration.
 * Handles decode, prebuffer, and encode pipelines.
 */

import { EventEmitter } from 'events';
import { spawn, ChildProcess } from 'child_process';
import { Logger } from '../utils/Logger.js';
import { EventBus } from '../core/events/EventBus.js';
import { VideoStream, VideoResolution, VIDEO_RESOLUTIONS } from './VideoStream.js';

const logger = Logger.create('VideoEngine');

/**
 * Hardware encoder types
 */
export type HardwareEncoder = 'nvenc' | 'qsv' | 'vaapi' | 'cpu';
export type HardwareDecoder = 'nvdec' | 'qsv' | 'vaapi' | 'cpu';

/**
 * Video engine configuration
 */
export interface VideoEngineConfig {
    /** FFmpeg binary path */
    ffmpegPath?: string;

    /** Preferred encoder order */
    encoderOrder?: HardwareEncoder[];

    /** Preferred decoder order */
    decoderOrder?: HardwareDecoder[];

    /** Prebuffer duration in seconds */
    prebufferDuration?: number;

    /** Enable hardware acceleration detection */
    detectHardware?: boolean;
}

/**
 * Camera stream session
 */
interface StreamSession {
    id: string;
    streamId: string;
    deviceId: string;
    process?: ChildProcess;
    prebuffer: Buffer[];
    maxPrebufferFrames: number;
    status: 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
    lastError?: string;
    resolution: VideoResolution;
    encoder: HardwareEncoder;
    decoder: HardwareDecoder;
}

/**
 * Output stream request
 */
export interface OutputStreamRequest {
    deviceId: string;
    streamId: string;
    resolution: keyof typeof VIDEO_RESOLUTIONS | VideoResolution;
    format: 'hls' | 'rtsp' | 'webrtc' | 'raw';
    forEcosystem?: 'homekit' | 'alexa' | 'google' | 'web';
}

/**
 * Video Engine - Central video processing
 */
class VideoEngineImpl extends EventEmitter {
    private config: VideoEngineConfig = {
        ffmpegPath: 'ffmpeg',
        encoderOrder: ['nvenc', 'qsv', 'cpu'],
        decoderOrder: ['nvdec', 'qsv', 'cpu'],
        prebufferDuration: 5,
        detectHardware: true,
    };

    private sessions = new Map<string, StreamSession>();
    private availableEncoder: HardwareEncoder = 'cpu';
    private availableDecoder: HardwareDecoder = 'cpu';
    private initialized = false;

    async init(config?: Partial<VideoEngineConfig>): Promise<void> {
        this.config = { ...this.config, ...config };

        logger.info('Initializing Video Engine...');

        if (this.config.detectHardware) {
            await this.detectHardwareCapabilities();
        }

        this.initialized = true;
        logger.info(`Video Engine initialized (encoder: ${this.availableEncoder}, decoder: ${this.availableDecoder})`);
    }

    /**
     * Detect available hardware encoders/decoders
     */
    private async detectHardwareCapabilities(): Promise<void> {
        logger.info('Detecting hardware acceleration capabilities...');

        // Check for NVENC/NVDEC
        if (await this.checkEncoder('h264_nvenc')) {
            this.availableEncoder = 'nvenc';
            logger.info('NVIDIA NVENC encoder available');
        }

        if (await this.checkDecoder('h264_cuvid')) {
            this.availableDecoder = 'nvdec';
            logger.info('NVIDIA NVDEC decoder available');
        }

        // Check for Intel Quick Sync
        if (this.availableEncoder === 'cpu' && await this.checkEncoder('h264_qsv')) {
            this.availableEncoder = 'qsv';
            logger.info('Intel Quick Sync encoder available');
        }

        if (this.availableDecoder === 'cpu' && await this.checkDecoder('h264_qsv')) {
            this.availableDecoder = 'qsv';
            logger.info('Intel Quick Sync decoder available');
        }

        if (this.availableEncoder === 'cpu') {
            logger.warn('No hardware encoder detected, using CPU (libx264)');
        }
        if (this.availableDecoder === 'cpu') {
            logger.warn('No hardware decoder detected, using CPU');
        }
    }

    private async checkEncoder(encoder: string): Promise<boolean> {
        return new Promise((resolve) => {
            const proc = spawn(this.config.ffmpegPath!, [
                '-hide_banner',
                '-f', 'lavfi',
                '-i', 'nullsrc',
                '-c:v', encoder,
                '-t', '0',
                '-f', 'null',
                '-'
            ], { stdio: ['ignore', 'ignore', 'pipe'] });

            let stderr = '';
            proc.stderr?.on('data', (data) => { stderr += data.toString(); });

            proc.on('close', (code) => {
                resolve(code === 0 && !stderr.includes('Unknown encoder') && !stderr.includes('Encoder not found'));
            });

            proc.on('error', () => resolve(false));

            // Timeout
            setTimeout(() => {
                proc.kill();
                resolve(false);
            }, 5000);
        });
    }

    private async checkDecoder(decoder: string): Promise<boolean> {
        return new Promise((resolve) => {
            const proc = spawn(this.config.ffmpegPath!, [
                '-hide_banner',
                '-decoders'
            ], { stdio: ['ignore', 'pipe', 'ignore'] });

            let stdout = '';
            proc.stdout?.on('data', (data) => { stdout += data.toString(); });

            proc.on('close', () => {
                resolve(stdout.includes(decoder));
            });

            proc.on('error', () => resolve(false));
        });
    }

    /**
     * Start a camera stream with prebuffering
     */
    async startStream(deviceId: string, stream: VideoStream): Promise<string> {
        const sessionId = `${deviceId}-${stream.id}-${Date.now()}`;

        logger.info(`Starting stream session: ${sessionId}`);

        const session: StreamSession = {
            id: sessionId,
            streamId: stream.id,
            deviceId,
            prebuffer: [],
            maxPrebufferFrames: (this.config.prebufferDuration ?? 5) * stream.config.fps,
            status: 'starting',
            resolution: stream.config.resolution,
            encoder: this.availableEncoder,
            decoder: this.availableDecoder,
        };

        this.sessions.set(sessionId, session);

        try {
            await this.startFFmpegProcess(session, stream);
            session.status = 'running';

            EventBus.emit('stream.started', { deviceId, streamId: stream.id });

            return sessionId;
        } catch (error) {
            session.status = 'error';
            session.lastError = (error as Error).message;

            EventBus.emit('stream.error', {
                deviceId,
                streamId: stream.id,
                error: session.lastError
            });

            throw error;
        }
    }

    /**
     * Start FFmpeg process for a stream
     */
    private async startFFmpegProcess(session: StreamSession, stream: VideoStream): Promise<void> {
        const args = this.buildFFmpegArgs(stream, session);

        logger.debug(`FFmpeg args: ${args.join(' ')}`);

        return new Promise((resolve, reject) => {
            const proc = spawn(this.config.ffmpegPath!, args, {
                stdio: ['ignore', 'pipe', 'pipe'],
            });

            session.process = proc;

            proc.stdout?.on('data', (data: Buffer) => {
                // Add to prebuffer
                session.prebuffer.push(data);

                // Trim prebuffer if too long
                while (session.prebuffer.length > session.maxPrebufferFrames) {
                    session.prebuffer.shift();
                }
            });

            proc.stderr?.on('data', (data: Buffer) => {
                const message = data.toString();
                if (message.includes('Error') || message.includes('error')) {
                    logger.warn(`FFmpeg: ${message.trim()}`);
                }
            });

            proc.on('spawn', () => {
                resolve();
            });

            proc.on('error', (error) => {
                reject(error);
            });

            proc.on('close', (code) => {
                if (code !== 0 && session.status === 'running') {
                    session.status = 'error';
                    session.lastError = `FFmpeg exited with code ${code}`;

                    EventBus.emit('stream.error', {
                        deviceId: session.deviceId,
                        streamId: session.streamId,
                        error: session.lastError
                    });
                }
            });
        });
    }

    /**
     * Build FFmpeg arguments for stream
     */
    private buildFFmpegArgs(stream: VideoStream, session: StreamSession): string[] {
        const args: string[] = [
            '-hide_banner',
            '-loglevel', 'warning',
        ];

        // Hardware decoder options
        if (session.decoder === 'nvdec') {
            args.push('-hwaccel', 'cuda');
            args.push('-hwaccel_output_format', 'cuda');
        } else if (session.decoder === 'qsv') {
            args.push('-hwaccel', 'qsv');
            args.push('-hwaccel_output_format', 'qsv');
        }

        // Input
        if (stream.config.protocol === 'rtsp') {
            args.push('-rtsp_transport', 'tcp');
        }
        args.push('-i', stream.config.url);

        // Video encoding
        args.push('-c:v');
        if (session.encoder === 'nvenc') {
            args.push('h264_nvenc');
            args.push('-preset', 'p4'); // Balanced preset
            args.push('-tune', 'ull'); // Ultra low latency
        } else if (session.encoder === 'qsv') {
            args.push('h264_qsv');
            args.push('-preset', 'faster');
        } else {
            args.push('libx264');
            args.push('-preset', 'ultrafast');
            args.push('-tune', 'zerolatency');
        }

        // Output format (raw h264 for internal use)
        args.push('-f', 'h264');
        args.push('-');

        return args;
    }

    /**
     * Stop a stream session
     */
    async stopStream(sessionId: string): Promise<void> {
        const session = this.sessions.get(sessionId);
        if (!session) return;

        logger.info(`Stopping stream session: ${sessionId}`);

        session.status = 'stopping';

        if (session.process) {
            session.process.kill('SIGTERM');

            // Force kill after timeout
            setTimeout(() => {
                if (session.process && !session.process.killed) {
                    session.process.kill('SIGKILL');
                }
            }, 5000);
        }

        session.status = 'stopped';
        this.sessions.delete(sessionId);

        EventBus.emit('stream.stopped', {
            deviceId: session.deviceId,
            streamId: session.streamId
        });
    }

    /**
     * Get prebuffer data for a session
     */
    getPrebuffer(sessionId: string): Buffer[] | null {
        const session = this.sessions.get(sessionId);
        return session?.prebuffer ?? null;
    }

    /**
     * Create an output stream at a specific resolution
     */
    async createOutputStream(request: OutputStreamRequest): Promise<string> {
        logger.info(`Creating output stream for ${request.deviceId} at ${JSON.stringify(request.resolution)}`);

        // TODO: Implement multi-resolution output
        // This would create a transcoding pipeline to the requested resolution

        return `output-${request.deviceId}-${Date.now()}`;
    }

    /**
     * Get hardware acceleration info
     */
    getHardwareInfo(): { encoder: HardwareEncoder; decoder: HardwareDecoder } {
        return {
            encoder: this.availableEncoder,
            decoder: this.availableDecoder,
        };
    }

    /**
     * Get all active sessions
     */
    getActiveSessions(): StreamSession[] {
        return Array.from(this.sessions.values())
            .filter(s => s.status === 'running');
    }

    /**
     * Shutdown all streams
     */
    async shutdown(): Promise<void> {
        logger.info('Shutting down Video Engine...');

        await Promise.all(
            Array.from(this.sessions.keys()).map(id => this.stopStream(id))
        );

        this.initialized = false;
    }
}

// Singleton instance
export const VideoEngine = new VideoEngineImpl();

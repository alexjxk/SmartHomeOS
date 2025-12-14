/**
 * SmartHomeOS - Video Stream Types
 */

export type VideoCodec = 'h264' | 'h265' | 'vp9' | 'av1';
export type AudioCodec = 'aac' | 'opus' | 'pcm';

export interface VideoResolution {
    width: number;
    height: number;
}

export interface VideoStreamConfig {
    /** Stream URL (RTSP, RTMP, etc.) */
    url: string;

    /** Video codec */
    codec: VideoCodec;

    /** Native resolution */
    resolution: VideoResolution;

    /** Frame rate */
    fps: number;

    /** Bitrate in kbps */
    bitrate: number;

    /** Audio codec if available */
    audioCodec?: AudioCodec;

    /** Whether stream requires authentication */
    requiresAuth?: boolean;

    /** Stream protocol */
    protocol: 'rtsp' | 'rtmp' | 'hls' | 'webrtc' | 'p2p';
}

export interface VideoStream {
    /** Stream identifier */
    id: string;

    /** Stream name (e.g., "Main", "Sub", "Low") */
    name: string;

    /** Whether this is the primary stream */
    primary: boolean;

    /** Stream configuration */
    config: VideoStreamConfig;

    /** Current status */
    status: 'inactive' | 'connecting' | 'streaming' | 'error';

    /** Last error message if any */
    lastError?: string;
}

/**
 * Standard video resolutions
 */
export const VIDEO_RESOLUTIONS = {
    '4K': { width: 3840, height: 2160 },
    '1440p': { width: 2560, height: 1440 },
    '1080p': { width: 1920, height: 1080 },
    '720p': { width: 1280, height: 720 },
    '480p': { width: 854, height: 480 },
    '360p': { width: 640, height: 360 },
    'thumbnail': { width: 320, height: 180 },
} as const;

export type StandardResolution = keyof typeof VIDEO_RESOLUTIONS;

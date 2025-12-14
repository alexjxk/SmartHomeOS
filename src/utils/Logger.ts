/**
 * SmartHomeOS - Logger Utility
 */

import winston from 'winston';

const { combine, timestamp, printf, colorize } = winston.format;

const logFormat = printf(({ level, message, timestamp, context }) => {
    return `${timestamp} [${context || 'System'}] ${level}: ${message}`;
});

const baseLogger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: combine(
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        logFormat
    ),
    transports: [
        new winston.transports.Console({
            format: combine(
                colorize(),
                timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
                logFormat
            ),
        }),
        new winston.transports.File({
            filename: 'logs/error.log',
            level: 'error'
        }),
        new winston.transports.File({
            filename: 'logs/combined.log'
        }),
    ],
});

/**
 * Context-aware logger
 */
export class Logger {
    private context: string;

    private constructor(context: string) {
        this.context = context;
    }

    static create(context: string): Logger {
        return new Logger(context);
    }

    info(message: string, meta?: Record<string, unknown>): void {
        baseLogger.info(message, { context: this.context, ...meta });
    }

    warn(message: string, meta?: Record<string, unknown>): void {
        baseLogger.warn(message, { context: this.context, ...meta });
    }

    error(message: string, error?: Error, meta?: Record<string, unknown>): void {
        baseLogger.error(message, {
            context: this.context,
            error: error?.message,
            stack: error?.stack,
            ...meta
        });
    }

    debug(message: string, meta?: Record<string, unknown>): void {
        baseLogger.debug(message, { context: this.context, ...meta });
    }

    verbose(message: string, meta?: Record<string, unknown>): void {
        baseLogger.verbose(message, { context: this.context, ...meta });
    }
}

// Default system logger
export const logger = Logger.create('System');

// src/errorHandler.js

export class BotError extends Error {
    constructor(message, type, recoverable = true) {
        super(message);
        this.name = 'BotError';
        this.type = type;
        this.recoverable = recoverable;
        this.timestamp = new Date().toISOString();
    }
}

export const ErrorTypes = {
    PROVIDER_ERROR: 'PROVIDER_ERROR',
    CONTRACT_ERROR: 'CONTRACT_ERROR',
    POOL_ERROR: 'POOL_ERROR',
    EXECUTION_ERROR: 'EXECUTION_ERROR',
    CONFIG_ERROR: 'CONFIG_ERROR',
    WALLET_ERROR: 'WALLET_ERROR'
};

export function logError(error, context = '') {
    const timestamp = new Date().toISOString();
    const prefix = context ? `[${timestamp}] ERROR [${context}]` : `[${timestamp}] ERROR`;
    console.error(`${prefix}:`, error.message);
    if (process.env.DEBUG && error.stack) {
        console.error(error.stack);
    }
}

export function logInfo(message, context = '') {
    const timestamp = new Date().toISOString();
    const prefix = context ? `[${timestamp}] [${context}]` : `[${timestamp}]`;
    console.log(`${prefix} ${message}`);
}

export function logWarn(message, context = '') {
    const timestamp = new Date().toISOString();
    const prefix = context ? `[${timestamp}] WARN [${context}]` : `[${timestamp}] WARN`;
    console.warn(`${prefix} ${message}`);
}

export async function withRetry(fn, maxRetries = 3, delayMs = 1000, context = '') {
    let lastError;
    for (let i = 0; i < maxRetries; i++) {
        try {
            return await fn();
        } catch (error) {
            lastError = error;
            logWarn(`Attempt ${i + 1}/${maxRetries} failed: ${error.message}`, context);
            if (i < maxRetries - 1) {
                await sleep(delayMs * (i + 1)); // Exponential backoff
            }
        }
    }
    throw lastError;
}

export function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// src/index.js
import { CONFIG } from "./config.js";
import { createProvider, initPools, getPoolCount, getProvider } from "./poolManager.js";
import { findArbPathsTree } from "./pathFinder.js";
import { findOpportunities, formatOpportunity } from "./opportunityFinder.js";
import { executeArbitrage, simulateArbitrage } from "./tradeExecutor.js";
import { logError, logInfo, logWarn, sleep } from "./errorHandler.js";

let isRunning = false;
let monitoringInterval = null;

// Scan for arbitrage opportunities
async function scanForOpportunities() {
    const poolCount = getPoolCount();
    if (poolCount === 0) {
        logWarn('Waiting for pools to populate...', 'Scanner');
        return [];
    }

    try {
        const paths = findArbPathsTree("USDC", CONFIG.MAX_PATH_DEPTH);
        const opportunities = findOpportunities(paths, CONFIG.INITIAL_AMOUNT_USDC);

        if (opportunities.length > 0) {
            console.log(`\n[${new Date().toISOString()}] Found ${opportunities.length} opportunities:`);

            for (const opp of opportunities) {
                console.log(`  ${formatOpportunity(opp)}`);

                // Check if profitable enough to execute
                if (opp.profit >= CONFIG.MIN_PROFIT_USD) {
                    logInfo(`Profitable opportunity found! Profit: $${opp.profit.toFixed(4)}`, 'Scanner');

                    if (CONFIG.hasPrivateKey()) {
                        // Run simulation first
                        const simResult = await simulateArbitrage(opp);
                        if (simResult.success && simResult.profit > 0) {
                            logInfo('Simulation passed, executing trade...', 'Scanner');
                            const result = await executeArbitrage(opp);
                            if (result && result.success) {
                                logInfo(`Trade executed! Actual profit: $${result.actualProfit.toFixed(4)}`, 'Executor');
                            } else {
                                logWarn(`Trade failed: ${result.error || result.reason}`, 'Executor');
                            }
                        } else {
                            logWarn('Simulation failed, skipping trade', 'Scanner');
                        }
                    } else {
                        logWarn('PRIVATE_KEY not configured - running in monitor-only mode', 'Scanner');
                    }
                }
            }
        }

        return opportunities;
    } catch (error) {
        logError(error, 'scanForOpportunities');
        return [];
    }
}

// Start continuous monitoring
async function startMonitoring() {
    logInfo('Starting continuous monitoring...', 'Monitor');

    // Initial delay to let pools populate
    logInfo('Waiting for initial pool data...', 'Monitor');
    await sleep(5000);

    // Do an initial scan
    await scanForOpportunities();

    // Set up periodic scanning
    monitoringInterval = setInterval(async () => {
        if (isRunning) {
            await scanForOpportunities();
        }
    }, CONFIG.MONITORING_INTERVAL_MS);

    logInfo(`Monitoring every ${CONFIG.MONITORING_INTERVAL_MS}ms`, 'Monitor');
}

// Stop monitoring
function stopMonitoring() {
    if (monitoringInterval) {
        clearInterval(monitoringInterval);
        monitoringInterval = null;
    }
    isRunning = false;
    logInfo('Monitoring stopped', 'Monitor');
}

// Graceful shutdown
async function shutdown(signal) {
    console.log(`\n[Shutdown] Received ${signal}, shutting down gracefully...`);
    stopMonitoring();

    try {
        const provider = getProvider();
        if (provider && provider.websocket) {
            provider.websocket.close();
        }
    } catch (e) {
        // Provider may not be initialized
    }

    process.exit(0);
}

// Main entry point
async function main() {
    console.log('===========================================');
    console.log('  Arbitrum DEX Arbitrage Bot');
    console.log('===========================================');
    console.log(`  Min Profit: $${CONFIG.MIN_PROFIT_USD}`);
    console.log(`  Slippage Tolerance: ${CONFIG.SLIPPAGE_TOLERANCE * 100}%`);
    console.log(`  Monitoring Interval: ${CONFIG.MONITORING_INTERVAL_MS}ms`);
    console.log(`  Trade Execution: ${CONFIG.hasPrivateKey() ? 'ENABLED' : 'DISABLED (no private key)'}`);
    console.log('===========================================\n');

    // Set up graceful shutdown handlers
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    // Handle uncaught errors
    process.on('uncaughtException', (error) => {
        logError(error, 'Uncaught Exception');
        // Don't exit - try to recover
    });

    process.on('unhandledRejection', (reason) => {
        console.error('[Error] Unhandled Rejection:', reason);
    });

    try {
        isRunning = true;

        // Create provider
        logInfo('Connecting to Arbitrum...', 'Main');
        await createProvider();

        // Initialize pools
        logInfo('Initializing pools...', 'Main');
        await initPools();

        // Start monitoring
        await startMonitoring();

        // Keep the process alive
        console.log('\n[Bot] Running... Press Ctrl+C to stop\n');

    } catch (error) {
        logError(error, 'Main');
        process.exit(1);
    }
}

// Run the bot
main();

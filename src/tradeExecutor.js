// src/tradeExecutor.js
import { ethers } from 'ethers';
import { CONFIG } from './config.js';
import { TOKENS } from './tokens.js';
import { getProvider, poolsDict } from './poolManager.js';
import { getWallet, getTokenBalance, approveToken } from './wallet.js';
import { executeUniswapSwap, executeSushiSwap, getRouterAddress } from './routers.js';
import { BotError, ErrorTypes, logError, logInfo, logWarn } from './errorHandler.js';

// Estimate gas cost in USD
async function estimateGasCostUSD(gasEstimate) {
    const provider = getProvider();
    const feeData = await provider.getFeeData();
    const gasPrice = feeData.gasPrice || ethers.parseUnits('0.1', 'gwei');
    const gasCostWei = gasEstimate * gasPrice;
    const gasCostETH = Number(ethers.formatEther(gasCostWei));

    // Get ETH price from pool
    const ethPricePool = poolsDict['WETH/USDC_uniswap'] || poolsDict['WETH/USDC_sushiswap'];
    const ethPriceUSD = ethPricePool ? ethPricePool.price : 3000; // Fallback

    return gasCostETH * ethPriceUSD;
}

// Execute a single swap on the specified exchange
async function executeSwap(swap, amountIn, minAmountOut) {
    const { from, to, exchange } = swap;

    logInfo(`Executing swap: ${from} -> ${to} on ${exchange}`, 'Executor');

    try {
        if (exchange === 'uniswap') {
            const poolData = poolsDict[`${from}/${to}_uniswap`];
            const feeTier = poolData?.feeTier || 500;
            return await executeUniswapSwap(from, to, amountIn, minAmountOut, feeTier);
        } else if (exchange === 'sushiswap') {
            return await executeSushiSwap(from, to, amountIn, minAmountOut);
        } else {
            throw new BotError(`Unknown exchange: ${exchange}`, ErrorTypes.EXECUTION_ERROR);
        }
    } catch (error) {
        throw new BotError(
            `Swap execution failed: ${error.message}`,
            ErrorTypes.EXECUTION_ERROR,
            true
        );
    }
}

// Calculate minimum output with slippage protection
function calculateMinOutput(expectedOutput, slippageTolerance) {
    const slippageMultiplier = 1 - slippageTolerance;
    return BigInt(Math.floor(Number(expectedOutput) * slippageMultiplier));
}

// Main arbitrage execution function
export async function executeArbitrage(opportunity) {
    const { path, initialUSDC, profit } = opportunity;

    console.log('\n========================================');
    console.log('[Execute] Starting arbitrage execution');
    console.log(`[Execute] Path: ${path.map(s => `${s.from}->${s.to}(${s.exchange})`).join(' -> ')}`);
    console.log(`[Execute] Expected profit: $${profit.toFixed(4)}`);
    console.log('========================================\n');

    try {
        const wallet = getWallet();

        // Step 1: Check wallet USDC balance
        const usdcToken = TOKENS.USDC;
        const balanceInfo = await getTokenBalance(usdcToken.address, usdcToken.decimals);
        const balanceFormatted = Number(balanceInfo.formatted);

        logInfo(`Wallet USDC balance: ${balanceFormatted}`, 'Executor');

        if (balanceFormatted < initialUSDC) {
            throw new BotError(
                `Insufficient USDC balance: ${balanceFormatted} < ${initialUSDC}`,
                ErrorTypes.EXECUTION_ERROR,
                false
            );
        }

        // Step 2: Estimate total gas cost
        let totalGasEstimate = 0n;
        for (const swap of path) {
            // Rough estimate per swap (Uniswap V3 uses more gas)
            const gasPerSwap = swap.exchange === 'uniswap' ? 150000n : 120000n;
            totalGasEstimate += gasPerSwap;
        }

        const gasCostUSD = await estimateGasCostUSD(totalGasEstimate);
        logInfo(`Estimated gas cost: $${gasCostUSD.toFixed(4)}`, 'Executor');

        // Step 3: Verify profit after gas
        const netProfit = profit - gasCostUSD;
        if (netProfit < CONFIG.MIN_PROFIT_USD) {
            logWarn(`ABORT: Net profit $${netProfit.toFixed(4)} below minimum $${CONFIG.MIN_PROFIT_USD}`, 'Executor');
            return { success: false, reason: 'Profit below minimum after gas' };
        }

        logInfo(`Net profit after gas: $${netProfit.toFixed(4)}`, 'Executor');

        // Step 4: Approve tokens for routers
        const startAmount = ethers.parseUnits(initialUSDC.toString(), usdcToken.decimals);

        // Approve starting token for the first router
        const firstExchange = path[0].exchange;
        const firstRouter = getRouterAddress(firstExchange);
        await approveToken(usdcToken.address, firstRouter, startAmount);

        // Step 5: Execute swaps in sequence
        let currentAmount = startAmount;
        let currentToken = 'USDC';

        for (let i = 0; i < path.length; i++) {
            const swap = path[i];
            const tokenOut = TOKENS[swap.to];
            const tokenIn = TOKENS[swap.from];

            // Get expected output from pool data
            const poolKey = `${swap.from}/${swap.to}_${swap.exchange}`;
            const pool = poolsDict[poolKey];

            if (!pool || !pool.price) {
                throw new BotError(`Pool not found: ${poolKey}`, ErrorTypes.EXECUTION_ERROR);
            }

            // Calculate expected output
            const currentAmountNum = Number(ethers.formatUnits(currentAmount, tokenIn.decimals));
            const expectedOutputNum = currentAmountNum * pool.price;
            const expectedOutput = ethers.parseUnits(
                expectedOutputNum.toFixed(tokenOut.decimals),
                tokenOut.decimals
            );

            // Calculate minimum output with slippage
            const minOutput = calculateMinOutput(expectedOutput, CONFIG.SLIPPAGE_TOLERANCE);

            logInfo(`Swap ${i + 1}/${path.length}: ${swap.from} -> ${swap.to}`, 'Executor');
            logInfo(`  Amount in: ${currentAmountNum.toFixed(6)} ${swap.from}`, 'Executor');
            logInfo(`  Expected out: ${expectedOutputNum.toFixed(6)} ${swap.to}`, 'Executor');
            logInfo(`  Min out (with slippage): ${Number(ethers.formatUnits(minOutput, tokenOut.decimals)).toFixed(6)} ${swap.to}`, 'Executor');

            // Approve intermediate token for next router if needed
            if (i > 0) {
                const router = getRouterAddress(swap.exchange);
                await approveToken(tokenIn.address, router, currentAmount);
            }

            // Execute the swap
            const result = await executeSwap(swap, currentAmount, minOutput);
            logInfo(`  TX confirmed: ${result.hash}`, 'Executor');

            // Update current amount for next swap
            // Note: In production, you should parse the swap event to get exact output
            // For now, we use the minimum output as a conservative estimate
            currentAmount = minOutput;
            currentToken = swap.to;
        }

        // Step 6: Verify final balance
        const finalBalanceInfo = await getTokenBalance(usdcToken.address, usdcToken.decimals);
        const finalBalanceFormatted = Number(finalBalanceInfo.formatted);
        const actualProfit = finalBalanceFormatted - balanceFormatted;

        console.log('\n========================================');
        console.log('[Execute] TRADE COMPLETED');
        console.log(`[Execute] Initial balance: ${balanceFormatted.toFixed(2)} USDC`);
        console.log(`[Execute] Final balance: ${finalBalanceFormatted.toFixed(2)} USDC`);
        console.log(`[Execute] Actual profit: $${actualProfit.toFixed(4)}`);
        console.log('========================================\n');

        return {
            success: true,
            initialBalance: balanceFormatted,
            finalBalance: finalBalanceFormatted,
            expectedProfit: profit,
            actualProfit,
            gasCost: gasCostUSD,
            path
        };

    } catch (error) {
        logError(error, 'executeArbitrage');
        return {
            success: false,
            error: error.message,
            type: error.type || 'UNKNOWN'
        };
    }
}

// Dry run - simulate without executing
export async function simulateArbitrage(opportunity) {
    const { path, initialUSDC, profit } = opportunity;

    console.log('\n[Simulate] Dry run of arbitrage...');
    console.log(`[Simulate] Path: ${path.map(s => `${s.from}->${s.to}(${s.exchange})`).join(' -> ')}`);

    let amount = initialUSDC;
    const steps = [];

    for (const swap of path) {
        const poolKey = `${swap.from}/${swap.to}_${swap.exchange}`;
        const pool = poolsDict[poolKey];

        if (!pool) {
            console.log(`[Simulate] FAILED - Pool not found: ${poolKey}`);
            return { success: false, reason: `Pool not found: ${poolKey}` };
        }

        const fee = swap.exchange === 'uniswap' ? 0.003 : 0.003;
        const newAmount = amount * pool.price * (1 - fee);

        steps.push({
            swap: `${swap.from} -> ${swap.to}`,
            exchange: swap.exchange,
            amountIn: amount,
            amountOut: newAmount,
            price: pool.price
        });

        amount = newAmount;
    }

    const simulatedProfit = amount - initialUSDC;

    console.log('[Simulate] Steps:');
    for (const step of steps) {
        console.log(`  ${step.swap} (${step.exchange}): ${step.amountIn.toFixed(4)} -> ${step.amountOut.toFixed(4)}`);
    }
    console.log(`[Simulate] Final amount: ${amount.toFixed(4)} USDC`);
    console.log(`[Simulate] Simulated profit: $${simulatedProfit.toFixed(4)}`);

    return {
        success: true,
        steps,
        finalAmount: amount,
        profit: simulatedProfit
    };
}

// src/routers.js
import { ethers } from 'ethers';
import { CONFIG } from './config.js';
import { getWallet } from './wallet.js';
import { TOKENS } from './tokens.js';

// Uniswap V3 SwapRouter ABI (minimal - only what we need)
const UNISWAP_V3_ROUTER_ABI = [
    // exactInputSingle - single hop swap
    'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)',
    // exactInput - multi-hop swap with encoded path
    'function exactInput((bytes path, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum)) external payable returns (uint256 amountOut)',
    // multicall for batching
    'function multicall(bytes[] calldata data) external payable returns (bytes[] memory results)'
];

// SushiSwap V2 Router ABI (minimal)
const SUSHI_V2_ROUTER_ABI = [
    // Swap exact tokens for tokens
    'function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)',
    // Get amounts out for a given path
    'function getAmountsOut(uint amountIn, address[] calldata path) external view returns (uint[] memory amounts)',
    // Get amounts in for a given path
    'function getAmountsIn(uint amountOut, address[] calldata path) external view returns (uint[] memory amounts)'
];

// Get Uniswap V3 SwapRouter contract
export function getUniswapRouter() {
    const wallet = getWallet();
    return new ethers.Contract(
        CONFIG.UNISWAP_V3_SWAP_ROUTER,
        UNISWAP_V3_ROUTER_ABI,
        wallet
    );
}

// Get SushiSwap V2 Router contract
export function getSushiRouter() {
    const wallet = getWallet();
    return new ethers.Contract(
        CONFIG.SUSHI_V2_ROUTER,
        SUSHI_V2_ROUTER_ABI,
        wallet
    );
}

// Build Uniswap V3 exactInputSingle parameters
export function buildUniswapSwapParams(tokenIn, tokenOut, amountIn, minAmountOut, feeTier = 500) {
    const wallet = getWallet();
    const deadline = Math.floor(Date.now() / 1000) + 60 * 5; // 5 minutes

    return {
        tokenIn: TOKENS[tokenIn].address,
        tokenOut: TOKENS[tokenOut].address,
        fee: feeTier,
        recipient: wallet.address,
        deadline,
        amountIn,
        amountOutMinimum: minAmountOut,
        sqrtPriceLimitX96: 0n // No price limit
    };
}

// Build SushiSwap V2 swap parameters
export function buildSushiSwapParams(tokenIn, tokenOut, amountIn, minAmountOut) {
    const wallet = getWallet();
    const deadline = Math.floor(Date.now() / 1000) + 60 * 5; // 5 minutes

    return {
        amountIn,
        amountOutMin: minAmountOut,
        path: [TOKENS[tokenIn].address, TOKENS[tokenOut].address],
        to: wallet.address,
        deadline
    };
}

// Execute Uniswap V3 swap
export async function executeUniswapSwap(tokenIn, tokenOut, amountIn, minAmountOut, feeTier = 500) {
    const router = getUniswapRouter();
    const params = buildUniswapSwapParams(tokenIn, tokenOut, amountIn, minAmountOut, feeTier);

    const tx = await router.exactInputSingle(params);
    const receipt = await tx.wait();

    return {
        success: true,
        hash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed
    };
}

// Execute SushiSwap V2 swap
export async function executeSushiSwap(tokenIn, tokenOut, amountIn, minAmountOut) {
    const router = getSushiRouter();
    const params = buildSushiSwapParams(tokenIn, tokenOut, amountIn, minAmountOut);

    const tx = await router.swapExactTokensForTokens(
        params.amountIn,
        params.amountOutMin,
        params.path,
        params.to,
        params.deadline
    );
    const receipt = await tx.wait();

    return {
        success: true,
        hash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed
    };
}

// Get expected output from SushiSwap
export async function getSushiAmountsOut(amountIn, tokenIn, tokenOut) {
    const router = getSushiRouter();
    const path = [TOKENS[tokenIn].address, TOKENS[tokenOut].address];

    try {
        const amounts = await router.getAmountsOut(amountIn, path);
        return amounts[amounts.length - 1];
    } catch (error) {
        return null;
    }
}

// Get router address by exchange name
export function getRouterAddress(exchange) {
    switch (exchange) {
        case 'uniswap':
            return CONFIG.UNISWAP_V3_SWAP_ROUTER;
        case 'sushiswap':
            return CONFIG.SUSHI_V2_ROUTER;
        default:
            throw new Error(`Unknown exchange: ${exchange}`);
    }
}

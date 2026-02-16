// src/poolManager.js
import { ethers } from "ethers";
import { TOKENS } from "./tokens.js";
import { generateCombinations } from "./combinations.js";
import { CONFIG } from "./config.js";
import { BotError, ErrorTypes, logError, logInfo, logWarn } from "./errorHandler.js";
import { decodeUniV3Price } from "./poolUtils.js";
import { readFileSync } from "fs";

const IUniswapV3Factory = JSON.parse(
    readFileSync(
        "./node_modules/@uniswap/v3-core/artifacts/contracts/interfaces/IUniswapV3Factory.sol/IUniswapV3Factory.json"
    )
);
const IUniswapV3Pool = JSON.parse(
    readFileSync(
        "./node_modules/@uniswap/v3-core/artifacts/contracts/interfaces/IUniswapV3Pool.sol/IUniswapV3Pool.json"
    )
);
const ISushiFactory = JSON.parse(
    readFileSync("./node_modules/@uniswap/v2-core/build/IUniswapV2Factory.json")
);
const ISushiPair = JSON.parse(
    readFileSync("./node_modules/@uniswap/v2-core/build/IUniswapV2Pair.json")
);

// Provider instance (will be initialized)
let provider = null;
let isConnected = false;

const UNISWAP_V3_FACTORY = CONFIG.UNISWAP_V3_FACTORY;
const SUSHI_V2_FACTORY = CONFIG.SUSHI_V2_FACTORY;

// In-memory dict
export const poolsDict = {};

// Create and configure provider with reconnection handling
export async function createProvider() {
    try {
        if (CONFIG.USE_HTTP_PROVIDER) {
            // Use HTTP provider (polling-based, works better with some networks/proxies)
            provider = new ethers.JsonRpcProvider(CONFIG.getHttpProviderUrl());
            logInfo('Using HTTP provider (polling mode)', 'Provider');
            isConnected = true;
        } else {
            // Use WebSocket provider (real-time updates)
            provider = new ethers.WebSocketProvider(CONFIG.getProviderUrl());

            // Handle WebSocket events
            provider.websocket.on('open', () => {
                logInfo('WebSocket connected', 'Provider');
                isConnected = true;
            });

            provider.websocket.on('close', async () => {
                logWarn('WebSocket disconnected, will attempt reconnect...', 'Provider');
                isConnected = false;
            });

            provider.websocket.on('error', (error) => {
                logError(error, 'WebSocket');
            });
        }

        return provider;
    } catch (error) {
        throw new BotError(
            `Failed to create provider: ${error.message}`,
            ErrorTypes.PROVIDER_ERROR,
            true
        );
    }
}

// Get provider instance
export function getProvider() {
    if (!provider) {
        throw new BotError('Provider not initialized', ErrorTypes.PROVIDER_ERROR, false);
    }
    return provider;
}

// Check connection status
export function isProviderConnected() {
    return isConnected;
}

// Pretty log
function logUpdate(label, price, isUpdate) {
    console.log(
        `${isUpdate ? "🔄 Got update" : "✅ Initial"} ${label} → price: ${price}`
    );
}

// Initialize a single Uniswap V3 pool
async function initUniswapPool(uniFactory, t1, t2) {
    const tok1 = TOKENS[t1];
    const tok2 = TOKENS[t2];

    const poolAddr = await uniFactory.getPool(tok1.address, tok2.address, 500);
    if (poolAddr === ethers.ZeroAddress) {
        return false;
    }

    const pool = new ethers.Contract(poolAddr, IUniswapV3Pool.abi, provider);
    const slot0 = await pool.slot0();

    const priceRaw = decodeUniV3Price(slot0[0], tok1.decimals, tok2.decimals);
    const price = priceRaw;
    const inversePrice = priceRaw === 0 ? 0 : 1 / priceRaw;

    const key = `${t1}/${t2}_uniswap`;
    poolsDict[key] = { exchange: "uniswap", poolAddress: poolAddr, feeTier: 500, price };

    const reverseKey = `${t2}/${t1}_uniswap`;
    poolsDict[reverseKey] = { exchange: "uniswap", poolAddress: poolAddr, feeTier: 500, price: inversePrice };

    logUpdate(key, price, false);
    logUpdate(reverseKey, inversePrice, false);

    // Subscribe to swap events
    pool.on("Swap", async () => {
        try {
            const s0 = await pool.slot0();
            const p = decodeUniV3Price(
                s0.sqrtPriceX96,
                tok1.decimals,
                tok2.decimals
            );
            const invP = p === 0 ? 0 : 1 / p;
            poolsDict[key].price = p;
            poolsDict[reverseKey].price = invP;
        } catch (error) {
            logError(error, `Uniswap Swap event ${key}`);
        }
    });

    return true;
}

// Initialize a single SushiSwap V2 pool
async function initSushiPool(sushiFactory, t1, t2) {
    const tok1 = TOKENS[t1];
    const tok2 = TOKENS[t2];

    const pairAddr = await sushiFactory.getPair(tok1.address, tok2.address);
    if (pairAddr === ethers.ZeroAddress) {
        return false;
    }

    const pair = new ethers.Contract(pairAddr, ISushiPair.abi, provider);
    const [r0, r1] = await pair.getReserves();

    const price = (Number(r1) / Number(r0)) * 10 ** (tok2.decimals - tok1.decimals);
    const inversePrice = price === 0 ? 0 : 1 / price;

    const key = `${t1}/${t2}_sushiswap`;
    poolsDict[key] = {
        exchange: "sushiswap",
        poolAddress: pairAddr,
        feeTier: 0.3,
        price,
    };
    logUpdate(key, price, false);

    const reverseKey = `${t2}/${t1}_sushiswap`;
    poolsDict[reverseKey] = {
        exchange: "sushiswap",
        poolAddress: pairAddr,
        feeTier: 0.3,
        price: inversePrice,
    };
    logUpdate(reverseKey, inversePrice, false);

    // Subscribe to sync events
    pair.on("Sync", async (r0, r1) => {
        try {
            const p = (Number(r1) / Number(r0)) * 10 ** (tok2.decimals - tok1.decimals);
            const invP = p === 0 ? 0 : 1 / p;
            poolsDict[key].price = p;
            poolsDict[reverseKey].price = invP;
        } catch (error) {
            logError(error, `SushiSwap Sync event ${key}`);
        }
    });

    return true;
}

// Init pools & subscribe
export async function initPools() {
    if (!provider) {
        throw new BotError('Provider not initialized. Call createProvider() first.', ErrorTypes.PROVIDER_ERROR, false);
    }

    try {
        const uniFactory = new ethers.Contract(
            UNISWAP_V3_FACTORY,
            IUniswapV3Factory.abi,
            provider
        );
        const sushiFactory = new ethers.Contract(
            SUSHI_V2_FACTORY,
            ISushiFactory.abi,
            provider
        );

        const combos = generateCombinations();
        let uniPoolsInit = 0;
        let sushiPoolsInit = 0;

        for (const [t1, t2] of combos) {
            // Initialize Uniswap V3 pool
            try {
                const success = await initUniswapPool(uniFactory, t1, t2);
                if (success) uniPoolsInit++;
            } catch (error) {
                logError(error, `Uniswap pool ${t1}/${t2}`);
                // Continue with other pools
            }

            // Initialize SushiSwap V2 pool
            try {
                const success = await initSushiPool(sushiFactory, t1, t2);
                if (success) sushiPoolsInit++;
            } catch (error) {
                logError(error, `SushiSwap pool ${t1}/${t2}`);
                // Continue with other pools
            }
        }

        logInfo(`Initialized ${uniPoolsInit} Uniswap V3 pools and ${sushiPoolsInit} SushiSwap V2 pools`, 'PoolManager');
        logInfo(`Total pools in dictionary: ${Object.keys(poolsDict).length}`, 'PoolManager');

    } catch (error) {
        throw new BotError(
            `Pool initialization failed: ${error.message}`,
            ErrorTypes.POOL_ERROR,
            true
        );
    }
}

// Get pool count
export function getPoolCount() {
    return Object.keys(poolsDict).length;
}

// src/poolManager.js
import { ethers } from "ethers";
import { TOKENS } from "./tokens.js";
import { generateCombinations } from "./combinations.js";
import {
    decodeUniV3Price,
    calcLiquidityUSD,
    formatPrecise,
} from "./poolUtils.js";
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

const provider = new ethers.WebSocketProvider(
    "wss://arb-mainnet.g.alchemy.com/v2/eKmAKndb6-mfnThKFmbYF"
);
const UNISWAP_V3_FACTORY = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
const SUSHI_V2_FACTORY = "0xc35DADB65012eC5796536bD9864eD8773aBc74C4";

// In-memory dict
export const poolsDict = {};

// Pretty log
function /* The `logUpdate` function is responsible for logging updates or initial values related to a
specific label, price, and liquidity in a formatted way. It takes parameters such as
`label`, `price`, `liquidityUSD`, and `isUpdate`. */
    logUpdate(label, price, isUpdate) {
    // console.log('liquidityUSD: ', liquidityUSD);
    // console.log('price: ', price);
    // console.log(
    //     `${isUpdate ? "🔄 Got update" : "✅ Initial"} ${label} → price: ${formatPrecise(price)}, liquidity: $${formatPrecise(liquidityUSD)}`
    // );

    console.log(
        `${isUpdate ? "🔄 Got update" : "✅ Initial"} ${label} → price: ${price}`
    );
}

// Init pools & subscribe
export async function initPools() {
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
    // console.log('combos: ', combos);
    for (const [t1, t2] of combos) {
        // console.log('t1: ', t1);
        // console.log('t2: ', t2);
        const tok1 = TOKENS[t1];
        const tok2 = TOKENS[t2];

        // Uniswap v3 (0.3%)
        const poolAddr = await uniFactory.getPool(tok1.address, tok2.address, 500);
        if (poolAddr !== ethers.ZeroAddress) {
            const pool = new ethers.Contract(poolAddr, IUniswapV3Pool.abi, provider);
            // console.log('pool: ', pool);
            const slot0 = await pool.slot0();
            //   const liquidity = await pool.liquidity();

            const priceRaw = decodeUniV3Price(slot0[0], tok1.decimals, tok2.decimals);

            // Always store price as token2 per token1 (Uniswap v3 convention)
            const price = priceRaw;

            // If you want price as token1 per token2 (reverse direction), use 1 / priceRaw
            const inversePrice = priceRaw === 0 ? 0 : 1 / priceRaw;
            // const liquidityAmount = Number(ethers.formatUnits(liquidity, 18));
            // const sqrtPrice = Math.sqrt(price);

            // // Estimate token0 and token1 amounts at current price
            // const amount0 = liquidityAmount / sqrtPrice;
            // const amount1 = liquidityAmount * sqrtPrice;

            // // Estimate USD value (assuming token0 is the quote, token1 is the base)
            // const liquidityUSD = amount0 * price + amount1;

            const key = `${t1}/${t2}_uniswap`;
            // poolsDict[key] = { exchange: "uniswap", poolAddress: poolAddr, feeTier: 3000, price, liquidityUSD };
            poolsDict[key] = { exchange: "uniswap", poolAddress: poolAddr, feeTier: 500, price };
            // logUpdate(key, price, liquidityUSD, false);

            const reverseKey = `${t2}/${t1}_uniswap`;
            poolsDict[reverseKey] = { exchange: "uniswap", poolAddress: poolAddr, feeTier: 500, price: inversePrice };

            logUpdate(key, price, false);
            logUpdate(reverseKey, inversePrice, false);

            pool.on("Swap", async () => {
                const s0 = await pool.slot0();
                // const liq = await pool.liquidity();
                const p = decodeUniV3Price(
                    s0.sqrtPriceX96,
                    tok1.decimals,
                    tok2.decimals
                );
                const invP = p === 0 ? 0 : 1 / p;
                // const liqUSD = Number(ethers.formatUnits(liq, 18)) * p;
                poolsDict[key].price = p;
                poolsDict[reverseKey].price = invP;
                // poolsDict[key].liquidityUSD = liqUSD;
                // logUpdate(key, p, liqUSD, true);
                // logUpdate(key, p, true);
                // logUpdate(reverseKey, invP, true);
            });
        }

        // // SushiSwap v2
        const pairAddr = await sushiFactory.getPair(tok1.address, tok2.address);
        if (pairAddr !== ethers.ZeroAddress) {
            const pair = new ethers.Contract(pairAddr, ISushiPair.abi, provider);
            const [r0, r1] = await pair.getReserves();

            const price =
                (Number(r1) / Number(r0)) * 10 ** (tok2.decimals - tok1.decimals);
            const inversePrice = price === 0 ? 0 : 1 / price;
            //   const liquidityUSD = calcLiquidityUSD(
            //     r0,
            //     r1,
            //     price,
            //     tok2.decimals,
            //     tok1.decimals
            //   );

            const key = `${t1}/${t2}_sushiswap`;
            poolsDict[key] = {
                exchange: "sushiswap",
                poolAddress: pairAddr,
                feeTier: 0.3,
                price,
                // liquidityUSD,
            };
            // logUpdate(key, price, liquidityUSD, false);
            logUpdate(key, price, false);

            const reverseKey = `${t2}/${t1}_sushiswap`;
            poolsDict[reverseKey] = {
                exchange: "sushiswap",
                poolAddress: pairAddr,
                feeTier: 0.3,
                price: inversePrice,
            };
            logUpdate(reverseKey, inversePrice, false);

            pair.on("Sync", async (r0, r1) => {
                const p =
                    (Number(r1) / Number(r0)) * 10 ** (tok2.decimals - tok1.decimals);
                const invP = p === 0 ? 0 : 1 / p;
                poolsDict[key].price = p;
                poolsDict[reverseKey].price = invP;
                // logUpdate(key, p, true);
                // logUpdate(reverseKey, invP, true);

                // const liqUSD = calcLiquidityUSD(
                //     r0,
                //     r1,
                //     p,
                //     tok1.decimals,
                //     tok2.decimals
                // );
                // poolsDict[key].liquidityUSD = liqUSD;
                // logUpdate(key, p, liqUSD, true);
            });
        }
    }
}

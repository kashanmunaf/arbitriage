// src/poolUtils.js
import { ethers } from "ethers";

// Decode Uniswap v3 sqrtPriceX96 → actual price
export function decodeUniV3Price(sqrtPriceX96, decimals0, decimals1) {
    // console.log('sqrtPriceX96: ', sqrtPriceX96);
    // console.log('decimals0: ', decimals0);
    // console.log('decimals1: ', decimals1);
    // const numerator = BigInt(sqrtPriceX96) * BigInt(sqrtPriceX96);
    // const denominator = BigInt(1) << BigInt(192);
    // let ratio = Number(numerator / denominator);
    // return ratio * 10 ** (decimals0 - decimals1);

    const numerator = BigInt(sqrtPriceX96) * BigInt(sqrtPriceX96);
    const denominator = 2n ** 192n;
    const decimalAdjustment = 10 ** (decimals1 - decimals0);
    const price = Number(numerator) / Number(denominator) * decimalAdjustment;
    return price;
}

// Format numbers with no rounding (show precise values)
export function formatPrecise(num, decimals = 18) {
    return Number(num).toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: decimals,
    });
}

// Rough USD liquidity calc (simplified)
export function calcLiquidityUSD(reserve0, reserve1, price, dec0, dec1) {
    const r0 = Number(reserve0) / 10 ** dec0;
    const r1 = Number(reserve1) / 10 ** dec1;
    return r0 * price + r1;
}


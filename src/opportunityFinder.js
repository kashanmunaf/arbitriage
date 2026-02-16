import { poolsDict } from "./poolManager.js";

const FEES = {
    uniswap: 0.003,    // 0.3%
    sushiswap: 0.003,  // 0.3%
};

export function findOpportunities(paths, initialUSDC = 1000) {
    const opportunities = [];
    for (const path of paths) {
        let amount = initialUSDC;
        let valid = true;
        for (const swap of path) {
            const poolKey = `${swap.from}/${swap.to}_${swap.exchange}`;
            const pool = poolsDict[poolKey];
            if (!pool) {
                valid = false;
                break;
            }
            if (pool.price === 0) {
                valid = false;
                break;
            }
            const fee = FEES[swap.exchange];
            const prevAmount = amount;
            amount = amount * pool.price * (1 - fee);
        }
        // Only consider if path ends with USDC and is profitable
        if (valid && path[path.length - 1].to === "USDC" && amount > initialUSDC) {
            // console.log(`  ✅ Opportunity found! Final USDC: ${amount} (Profit: ${amount - initialUSDC})`);
            opportunities.push({
                path,
                initialUSDC,
                finalUSDC: amount,
                profit: amount - initialUSDC,
            });
        } else {
            // console.log(`  ❌ No opportunity. Final USDC: ${amount} (Profit: ${amount - initialUSDC})`);
        }
    }
    return opportunities;
}
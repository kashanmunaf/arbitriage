// src/opportunityFinder.js
import { poolsDict } from "./poolManager.js";
import { logError } from "./errorHandler.js";

const FEES = {
    uniswap: 0.003,    // 0.3%
    sushiswap: 0.003,  // 0.3%
};

export function findOpportunities(paths, initialUSDC = 1000) {
    const opportunities = [];

    for (const path of paths) {
        try {
            let amount = initialUSDC;
            let valid = true;

            for (const swap of path) {
                const poolKey = `${swap.from}/${swap.to}_${swap.exchange}`;
                const pool = poolsDict[poolKey];

                // Validate pool exists
                if (!pool) {
                    valid = false;
                    break;
                }

                // Validate price is a valid number
                if (typeof pool.price !== 'number' || isNaN(pool.price) || pool.price <= 0) {
                    valid = false;
                    break;
                }

                // Validate fee exists
                const fee = FEES[swap.exchange];
                if (typeof fee !== 'number') {
                    valid = false;
                    break;
                }

                amount = amount * pool.price * (1 - fee);

                // Sanity check - amount should not be astronomical (likely calculation error)
                if (amount > initialUSDC * 100) {
                    valid = false;
                    break;
                }

                // Sanity check - amount should not be near zero
                if (amount < initialUSDC * 0.001) {
                    valid = false;
                    break;
                }
            }

            // Only consider if path ends with USDC and is profitable
            if (valid && path[path.length - 1].to === "USDC" && amount > initialUSDC) {
                opportunities.push({
                    path,
                    initialUSDC,
                    finalUSDC: amount,
                    profit: amount - initialUSDC,
                    profitPercent: ((amount - initialUSDC) / initialUSDC) * 100,
                    timestamp: Date.now()
                });
            }
        } catch (error) {
            logError(error, 'findOpportunities');
        }
    }

    // Sort by profit descending
    return opportunities.sort((a, b) => b.profit - a.profit);
}

// Format opportunity for display
export function formatOpportunity(opp) {
    const pathStr = opp.path
        .map(swap => `${swap.from}->${swap.to}(${swap.exchange})`)
        .join(' -> ');
    return `${pathStr} | Profit: $${opp.profit.toFixed(4)} (${opp.profitPercent.toFixed(2)}%)`;
}

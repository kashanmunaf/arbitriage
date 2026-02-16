// src/index.js
import { initPools, poolsDict } from "./poolManager.js";
import { findArbPathsTree, printPathsTree } from "./pathFinder.js";
import { findOpportunities } from "./opportunityFinder.js";

async function main() {
    console.log("🚀 Starting Arb Bot (Arbitrum)...\n");
    await initPools();

    setTimeout(() => {
        const paths = findArbPathsTree("USDC", 4);
        const opportunities = findOpportunities(paths, 1000);

        console.log("\n💰 Arbitrage Opportunities:");
        for (const opp of opportunities) {
            console.log(
                `${opp.path.map(swap => `${swap.from}->${swap.to}(${swap.exchange})`).join(" -> ")} | Profit: ${opp.profit.toFixed(2)} USDC`
            );
        }
    }, 4000); // Give poolsDict time to populate
}

main();

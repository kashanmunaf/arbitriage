import { poolsDict } from "./poolManager.js";
import { TOKENS } from "./tokens.js";

export function findArbPathsTree(startToken = "USDC", maxDepth = 4) {
    const paths = [];

    function dfs(current, path) {
        if (path.length > maxDepth) return;
        if (
            current === startToken &&
            path.length > 0 &&
            path[path.length - 1].to === startToken
        ) {
            paths.push([...path]);
            return;
        }
        for (const nextToken of Object.keys(TOKENS)) {
            if (nextToken === current) continue;
            // Only allow USDC at the end, not in the middle
            if (nextToken === startToken && path.length === 0) continue;
            for (const exchange of ["uniswap", "sushiswap"]) {
                const key = `${current}/${nextToken}_${exchange}`;
                if (poolsDict[key]) {
                    // Prevent immediate reversal on the same exchange
                    if (
                        path.length > 0 &&
                        path[path.length - 1].from === nextToken &&
                        path[path.length - 1].to === current &&
                        path[path.length - 1].exchange === exchange
                    ) {
                        continue;
                    }
                    // Prevent cycles (repeating the same swap in the same direction and exchange)
                    if (
                        path.some(
                            swap =>
                                swap.from === current &&
                                swap.to === nextToken &&
                                swap.exchange === exchange
                        )
                    ) {
                        continue;
                    }
                    path.push({ from: current, to: nextToken, exchange });
                    dfs(nextToken, path);
                    path.pop();
                }
            }
        }
    }

    dfs(startToken, []);
    return paths;
}

export function printPathsTree(paths) {
    function printPath(path, depth = 0) {
        // console.log('path: ', path);
        for (let i = 0; i < path.length; i++) {
            const swap = path[i];
            const indent = "  ".repeat(i);
            console.log(
                `${indent}${swap.from} -> ${swap.to} (${swap.exchange})`
            );
        }
        console.log(""); // Blank line between paths
    }
    for (const path of paths) {
        printPath(path);
    }
}
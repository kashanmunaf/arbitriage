// src/combinations.js
import { TOKENS } from "./tokens.js";

export function generateCombinations() {
    const tokens = Object.keys(TOKENS);
    const combos = [];

    for (let i = 0; i < tokens.length; i++) {
        for (let j = i + 1; j < tokens.length; j++) {
            combos.push([tokens[i], tokens[j]]);
        }
    }
    return combos;
}

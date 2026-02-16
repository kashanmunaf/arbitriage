// src/config.js
import 'dotenv/config';

// Disable SSL verification for corporate proxies (development only!)
// Remove this in production
if (process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '1') {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
}

export const CONFIG = {
    // Provider
    ALCHEMY_API_KEY: process.env.ALCHEMY_API_KEY,
    ALCHEMY_WS_URL: process.env.ALCHEMY_WS_URL || 'wss://arb-mainnet.g.alchemy.com/v2',
    ALCHEMY_HTTP_URL: process.env.ALCHEMY_HTTP_URL || 'https://arb-mainnet.g.alchemy.com/v2',
    USE_HTTP_PROVIDER: process.env.USE_HTTP_PROVIDER === 'true',

    // Wallet (for trade execution)
    PRIVATE_KEY: process.env.PRIVATE_KEY,

    // Contract addresses (Arbitrum)
    UNISWAP_V3_FACTORY: '0x1F98431c8aD98523631AE4a59f267346ea31F984',
    UNISWAP_V3_SWAP_ROUTER: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
    SUSHI_V2_FACTORY: '0xc35DADB65012eC5796536bD9864eD8773aBc74C4',
    SUSHI_V2_ROUTER: '0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506',

    // Bot settings
    MIN_PROFIT_USD: 1.0,          // Minimum profit to execute trade
    MAX_GAS_PRICE_GWEI: 0.5,      // Arbitrum gas is cheap
    SLIPPAGE_TOLERANCE: 0.005,    // 0.5%
    MONITORING_INTERVAL_MS: 1000, // Check opportunities every second
    MAX_PATH_DEPTH: 4,            // Maximum swap hops
    INITIAL_AMOUNT_USDC: 1000,    // Default amount for opportunity calculation

    getProviderUrl() {
        if (!this.ALCHEMY_API_KEY) {
            throw new Error('ALCHEMY_API_KEY not set in environment');
        }
        if (this.USE_HTTP_PROVIDER) {
            return `${this.ALCHEMY_HTTP_URL}/${this.ALCHEMY_API_KEY}`;
        }
        return `${this.ALCHEMY_WS_URL}/${this.ALCHEMY_API_KEY}`;
    },

    getHttpProviderUrl() {
        if (!this.ALCHEMY_API_KEY) {
            throw new Error('ALCHEMY_API_KEY not set in environment');
        }
        return `${this.ALCHEMY_HTTP_URL}/${this.ALCHEMY_API_KEY}`;
    },

    hasPrivateKey() {
        return this.PRIVATE_KEY && this.PRIVATE_KEY !== 'your_private_key_here';
    }
};

// src/wallet.js
import { ethers } from 'ethers';
import { CONFIG } from './config.js';
import { getProvider } from './poolManager.js';
import { BotError, ErrorTypes, logInfo, logError } from './errorHandler.js';

// ERC20 ABI for token interactions
const ERC20_ABI = [
    'function balanceOf(address owner) view returns (uint256)',
    'function allowance(address owner, address spender) view returns (uint256)',
    'function approve(address spender, uint256 amount) returns (bool)',
    'function decimals() view returns (uint8)',
    'function symbol() view returns (string)'
];

let wallet = null;

// Get or create wallet instance
export function getWallet() {
    if (!wallet) {
        if (!CONFIG.hasPrivateKey()) {
            throw new BotError(
                'PRIVATE_KEY not set in environment',
                ErrorTypes.WALLET_ERROR,
                false
            );
        }

        const provider = getProvider();
        wallet = new ethers.Wallet(CONFIG.PRIVATE_KEY, provider);
        logInfo(`Wallet loaded: ${wallet.address}`, 'Wallet');
    }
    return wallet;
}

// Get wallet address
export function getWalletAddress() {
    return getWallet().address;
}

// Get ETH balance
export async function getEthBalance() {
    const w = getWallet();
    const provider = getProvider();
    const balance = await provider.getBalance(w.address);
    return {
        raw: balance,
        formatted: ethers.formatEther(balance)
    };
}

// Get token balance
export async function getTokenBalance(tokenAddress, decimals = 18) {
    const w = getWallet();
    const token = new ethers.Contract(tokenAddress, ERC20_ABI, w);
    const balance = await token.balanceOf(w.address);
    return {
        raw: balance,
        formatted: ethers.formatUnits(balance, decimals)
    };
}

// Check token allowance
export async function getTokenAllowance(tokenAddress, spenderAddress) {
    const w = getWallet();
    const token = new ethers.Contract(tokenAddress, ERC20_ABI, w);
    return await token.allowance(w.address, spenderAddress);
}

// Approve token spending
export async function approveToken(tokenAddress, spenderAddress, amount) {
    const w = getWallet();
    const token = new ethers.Contract(tokenAddress, ERC20_ABI, w);

    try {
        // Check current allowance
        const currentAllowance = await token.allowance(w.address, spenderAddress);
        if (currentAllowance >= amount) {
            logInfo(`Token already approved (allowance: ${currentAllowance})`, 'Wallet');
            return null; // Already approved
        }

        logInfo(`Approving ${amount} tokens for ${spenderAddress}...`, 'Wallet');
        const tx = await token.approve(spenderAddress, amount);
        const receipt = await tx.wait();

        logInfo(`Approval confirmed in block ${receipt.blockNumber}`, 'Wallet');
        return receipt;
    } catch (error) {
        throw new BotError(
            `Token approval failed: ${error.message}`,
            ErrorTypes.WALLET_ERROR,
            true
        );
    }
}

// Approve maximum amount (for convenience)
export async function approveTokenMax(tokenAddress, spenderAddress) {
    return await approveToken(tokenAddress, spenderAddress, ethers.MaxUint256);
}

// Get token info
export async function getTokenInfo(tokenAddress) {
    const w = getWallet();
    const token = new ethers.Contract(tokenAddress, ERC20_ABI, w);

    try {
        const [symbol, decimals, balance] = await Promise.all([
            token.symbol(),
            token.decimals(),
            token.balanceOf(w.address)
        ]);

        return {
            address: tokenAddress,
            symbol,
            decimals,
            balance: {
                raw: balance,
                formatted: ethers.formatUnits(balance, decimals)
            }
        };
    } catch (error) {
        logError(error, 'getTokenInfo');
        return null;
    }
}

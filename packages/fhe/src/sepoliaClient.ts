import {
  encodeConfidentialBalanceOfCalldata,
  encodeDrawMysteryCardCalldata,
  encodeFaucetMintCalldata,
  encodeNextMatchIdCalldata,
  encodeOpenMysteryBoxCalldata,
  encodeRollEncryptedDiceCalldata,
  encodeSetOperatorCalldata,
  encodeStartSoloMatchCalldata,
  isValidEthAddress,
} from './abi.js';
import {
  SEPOLIA_CHAIN_HEX,
  SEPOLIA_CHAIN_ID,
  ZAMA_SEPOLIA_INFRA,
  ZERO_ADDRESS,
} from './constants.js';
import deploymentsJson from './deployments.sepolia.json' with { type: 'json' };
import type { SepoliaInfraStatus, SepoliaWalletState } from './types.js';

interface Eip1193Provider {
  isMetaMask?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
}

function getInjectedProvider(): { provider: Eip1193Provider | null; name: string | null } {
  const g = globalThis as { ethereum?: Eip1193Provider };
  const eth = g?.ethereum ?? null;
  if (!eth) return { provider: null, name: null };
  const name = eth.isRabby
    ? 'Rabby Wallet'
    : eth.isMetaMask
      ? 'MetaMask'
      : eth.isCoinbaseWallet
        ? 'Coinbase Wallet'
        : 'EIP-1193 Wallet';
  return { provider: eth, name };
}

async function jsonRpcCall<T = string>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  timeoutMs = 7000,
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { message?: string } };
    if (body.error) throw new Error(body.error.message ?? 'RPC error');
    return body.result as T;
  } finally {
    clearTimeout(timer);
  }
}

export function getDefaultSepoliaAddresses(): { arenaAddress: string; tokenAddress: string } {
  return {
    arenaAddress: deploymentsJson.DodMonoConfidentialArena || ZERO_ADDRESS,
    tokenAddress: deploymentsJson.ConfidentialDodToken || ZERO_ADDRESS,
  };
}

/**
 * Probes Ethereum Sepolia RPCs to verify live Zama FHEVM infrastructure contracts
 * (`ACL`, `FHEVMExecutor`, `KMSVerifier`) and optionally deployed DodMono X contracts.
 */
export async function probeSepoliaZamaInfra(
  arenaAddress = getDefaultSepoliaAddresses().arenaAddress,
  tokenAddress = getDefaultSepoliaAddresses().tokenAddress,
  customRpcUrl?: string,
): Promise<SepoliaInfraStatus> {
  const urls = customRpcUrl ? [customRpcUrl, ...ZAMA_SEPOLIA_INFRA.rpcUrls] : [...ZAMA_SEPOLIA_INFRA.rpcUrls];
  let lastError = 'All Sepolia RPC endpoints unreachable';

  for (const rpcUrl of urls) {
    try {
      const [blockHex, aclCode, execCode, kmsCode] = await Promise.all([
        jsonRpcCall<string>(rpcUrl, 'eth_blockNumber', []),
        jsonRpcCall<string>(rpcUrl, 'eth_getCode', [ZAMA_SEPOLIA_INFRA.contracts.acl, 'latest']),
        jsonRpcCall<string>(rpcUrl, 'eth_getCode', [ZAMA_SEPOLIA_INFRA.contracts.fhevmExecutor, 'latest']),
        jsonRpcCall<string>(rpcUrl, 'eth_getCode', [ZAMA_SEPOLIA_INFRA.contracts.kmsVerifier, 'latest']),
      ]);

      const checkContract = async (addr: string): Promise<boolean> => {
        if (!isValidEthAddress(addr) || addr.toLowerCase() === ZERO_ADDRESS) return false;
        const code = await jsonRpcCall<string>(rpcUrl, 'eth_getCode', [addr, 'latest']);
        return Boolean(code && code !== '0x');
      };

      const [arenaDeployed, tokenDeployed] = await Promise.all([
        checkContract(arenaAddress),
        checkContract(tokenAddress),
      ]);

      return {
        reachable: true,
        chainId: SEPOLIA_CHAIN_ID,
        blockNumber: Number.parseInt(blockHex, 16),
        rpcUrl,
        aclDeployed: Boolean(aclCode && aclCode !== '0x'),
        executorDeployed: Boolean(execCode && execCode !== '0x'),
        kmsVerifierDeployed: Boolean(kmsCode && kmsCode !== '0x'),
        arenaDeployed,
        tokenDeployed,
        checkedAt: Date.now(),
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    reachable: false,
    chainId: SEPOLIA_CHAIN_ID,
    blockNumber: null,
    rpcUrl: urls[0],
    aclDeployed: false,
    executorDeployed: false,
    kmsVerifierDeployed: false,
    arenaDeployed: false,
    tokenDeployed: false,
    checkedAt: Date.now(),
    error: lastError,
  };
}

/**
 * Connects an EIP-1193 browser wallet and ensures the user is on Ethereum Sepolia (11155111).
 */
export async function connectSepoliaWallet(
  arenaAddress = getDefaultSepoliaAddresses().arenaAddress,
  tokenAddress = getDefaultSepoliaAddresses().tokenAddress,
): Promise<SepoliaWalletState> {
  const { provider, name } = getInjectedProvider();
  if (!provider) {
    throw new Error('No EIP-1193 wallet detected. Install MetaMask or Rabby to interact on Sepolia.');
  }

  const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
  const address = accounts?.[0] ?? null;
  if (!address) throw new Error('Wallet connection rejected.');

  let chainHex = (await provider.request({ method: 'eth_chainId' })) as string;
  let chainId = Number.parseInt(chainHex, 16);

  if (chainId !== SEPOLIA_CHAIN_ID) {
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: SEPOLIA_CHAIN_HEX }],
      });
    } catch (switchErr: unknown) {
      const code = (switchErr as { code?: number })?.code;
      if (code === 4902) {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: SEPOLIA_CHAIN_HEX,
              chainName: 'Ethereum Sepolia',
              nativeCurrency: { name: 'SepoliaETH', symbol: 'ETH', decimals: 18 },
              rpcUrls: [...ZAMA_SEPOLIA_INFRA.rpcUrls],
              blockExplorerUrls: [ZAMA_SEPOLIA_INFRA.explorerBaseUrl],
            },
          ],
        });
      } else {
        throw switchErr;
      }
    }
    chainHex = (await provider.request({ method: 'eth_chainId' })) as string;
    chainId = Number.parseInt(chainHex, 16);
  }

  return {
    connected: true,
    address,
    chainId,
    isSepolia: chainId === SEPOLIA_CHAIN_ID,
    providerName: name,
    arenaAddress,
    tokenAddress,
    relayerUrl: ZAMA_SEPOLIA_INFRA.relayerUrl,
  };
}

/** Sends `ConfidentialDodToken.faucetMint()` on Sepolia via connected EIP-1193 wallet. */
export async function sendSepoliaFaucetMintTx(tokenAddress: string, fromAddress: string): Promise<string> {
  const { provider } = getInjectedProvider();
  if (!provider) throw new Error('Wallet provider not available');
  if (!isValidEthAddress(tokenAddress) || tokenAddress.toLowerCase() === ZERO_ADDRESS) {
    throw new Error('ConfidentialDodToken Sepolia address is not configured yet.');
  }
  const txHash = (await provider.request({
    method: 'eth_sendTransaction',
    params: [
      {
        from: fromAddress,
        to: tokenAddress,
        data: encodeFaucetMintCalldata(),
      },
    ],
  })) as string;
  return txHash;
}

/** Sends ERC-7984 `setOperator(arena, until)` so the Arena contract can settle confidential cDOD. */
export async function sendSepoliaSetOperatorTx(
  tokenAddress: string,
  arenaAddress: string,
  fromAddress: string,
  durationSeconds = 86_400,
): Promise<string> {
  const { provider } = getInjectedProvider();
  if (!provider) throw new Error('Wallet provider not available');
  if (!isValidEthAddress(tokenAddress) || !isValidEthAddress(arenaAddress)) {
    throw new Error('Sepolia contract addresses are not configured yet.');
  }
  const until = Math.floor(Date.now() / 1000) + durationSeconds;
  const txHash = (await provider.request({
    method: 'eth_sendTransaction',
    params: [
      {
        from: fromAddress,
        to: tokenAddress,
        data: encodeSetOperatorCalldata(arenaAddress, until),
      },
    ],
  })) as string;
  return txHash;
}

/** Reads the user's on-chain encrypted `euint64` cDOD balance handle via `eth_call`. */
export async function readSepoliaBalanceHandle(
  tokenAddress: string,
  account: string,
  rpcUrl = ZAMA_SEPOLIA_INFRA.rpcUrls[0],
): Promise<string> {
  if (!isValidEthAddress(tokenAddress) || tokenAddress.toLowerCase() === ZERO_ADDRESS) {
    throw new Error('ConfidentialDodToken Sepolia address is not configured.');
  }
  const result = await jsonRpcCall<string>(rpcUrl, 'eth_call', [
    { to: tokenAddress, data: encodeConfidentialBalanceOfCalldata(account) },
    'latest',
  ]);
  return result;
}

/** Reads `DodMonoConfidentialArena.nextMatchId()` from Ethereum Sepolia. */
export async function readSepoliaNextMatchId(
  arenaAddress: string,
  rpcUrl = ZAMA_SEPOLIA_INFRA.rpcUrls[0],
): Promise<number> {
  if (!isValidEthAddress(arenaAddress) || arenaAddress.toLowerCase() === ZERO_ADDRESS) {
    throw new Error('DodMonoConfidentialArena Sepolia address is not configured.');
  }
  const hex = await jsonRpcCall<string>(rpcUrl, 'eth_call', [
    { to: arenaAddress, data: encodeNextMatchIdCalldata() },
    'latest',
  ]);
  return Number.parseInt(hex, 16);
}

async function sendSepoliaArenaTx(arenaAddress: string, fromAddress: string, data: string): Promise<string> {
  const { provider } = getInjectedProvider();
  if (!provider) throw new Error('Wallet provider not available');
  if (!isValidEthAddress(arenaAddress) || arenaAddress.toLowerCase() === ZERO_ADDRESS) {
    throw new Error('DodMonoConfidentialArena Sepolia address is not configured yet.');
  }
  return (await provider.request({
    method: 'eth_sendTransaction',
    params: [{ from: fromAddress, to: arenaAddress, data }],
  })) as string;
}

/** Starts a 1-wallet solo confidential match on Sepolia (mints encrypted ERC-7984 bankroll + Secret Mission). */
export async function sendSepoliaStartSoloMatchTx(
  arenaAddress: string,
  fromAddress: string,
  startingBankroll = 15_000,
): Promise<string> {
  return sendSepoliaArenaTx(arenaAddress, fromAddress, encodeStartSoloMatchCalldata(startingBankroll));
}

/** Rolls threshold-encrypted `FHE.randEuint8()` dice on Sepolia. */
export async function sendSepoliaRollDiceTx(
  arenaAddress: string,
  fromAddress: string,
  matchId: number,
): Promise<string> {
  return sendSepoliaArenaTx(arenaAddress, fromAddress, encodeRollEncryptedDiceCalldata(matchId));
}

/** Opens a provable-odds (5%/15%/30%/50%) Confidential Mystery Box on Sepolia with private ERC-7984 mint. */
export async function sendSepoliaOpenMysteryBoxTx(
  arenaAddress: string,
  fromAddress: string,
  matchId: number,
): Promise<string> {
  return sendSepoliaArenaTx(arenaAddress, fromAddress, encodeOpenMysteryBoxCalldata(matchId));
}

/** Deals a private owner-ACL Mystery Vault Card (`euint8`) on Sepolia. */
export async function sendSepoliaDrawCardTx(
  arenaAddress: string,
  fromAddress: string,
  matchId: number,
): Promise<string> {
  return sendSepoliaArenaTx(arenaAddress, fromAddress, encodeDrawMysteryCardCalldata(matchId));
}

export function getSepoliaTxUrl(txHash: string): string {
  return `${ZAMA_SEPOLIA_INFRA.explorerBaseUrl}/tx/${txHash}`;
}

export function getSepoliaAddressUrl(address: string): string {
  return `${ZAMA_SEPOLIA_INFRA.explorerBaseUrl}/address/${address}`;
}

// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title ConfidentialDodToken (cDOD)
 * @notice ERC-7984 Confidential Monopoly Banknote powered by the Zama Protocol (FHEVM).
 * @dev Every player's bankroll is stored on-chain as an `euint64` ciphertext.
 *      Only the token holder can decrypt their balance via EIP-712 `userDecrypt`.
 *      `DodMonoConfidentialArena` never receives permanent ACL to user balances;
 *      instead, solvency checks run inside `clampAffordableBid()` using least-privilege
 *      `FHE.allowTransient` and zero-leak `FHE.select` clamping (no revert oracle!).
 */
contract ConfidentialDodToken is ERC7984, ZamaEthereumConfig, Ownable {
    uint64 public constant FAUCET_AMOUNT = 15_000;
    uint256 public constant FAUCET_COOLDOWN = 5 minutes;

    address public arena;
    mapping(address => uint256) public lastFaucetAt;

    error OnlyArena(address caller);
    error ZeroArenaAddress();
    error FaucetCooldownActive(uint256 nextAvailableAt);
    error UnauthorizedCipherHandle(address caller);

    event ArenaUpdated(address indexed previousArena, address indexed newArena);
    event FaucetMinted(address indexed player, uint64 amount);

    modifier onlyArena() {
        if (msg.sender != arena) revert OnlyArena(msg.sender);
        _;
    }

    constructor(address initialOwner)
        ERC7984("Confidential DodDollar", "cDOD", "https://github.com/chenn19I/Dodmono-X")
        Ownable(initialOwner)
    {}

    /**
     * @notice Integer Monopoly banknotes (1 cDOD = $1 on the 3D Monopoly board).
     */
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    /**
     * @notice Binds the authorized DodMonoConfidentialArena game contract.
     */
    function setArena(address newArena) external onlyOwner {
        if (newArena == address(0)) revert ZeroArenaAddress();
        address prev = arena;
        arena = newArena;
        emit ArenaUpdated(prev, newArena);
    }

    /**
     * @notice Testnet confidential faucet: mints 15,000 encrypted cDOD directly to caller.
     */
    function faucetMint() external returns (euint64 minted) {
        uint256 last = lastFaucetAt[msg.sender];
        if (last != 0 && block.timestamp < last + FAUCET_COOLDOWN) {
            revert FaucetCooldownActive(last + FAUCET_COOLDOWN);
        }
        lastFaucetAt[msg.sender] = block.timestamp;
        minted = _mint(msg.sender, FHE.asEuint64(FAUCET_AMOUNT));
        emit FaucetMinted(msg.sender, FAUCET_AMOUNT);
    }

    /**
     * @notice Mints match starting bankroll, START salary, card rewards, or secret mission payouts.
     */
    function mintMatchBankroll(address player, uint64 amount) external onlyArena returns (euint64 minted) {
        minted = _mint(player, FHE.asEuint64(amount));
        FHE.allowTransient(minted, msg.sender);
    }

    /**
     * @notice Mints an ALREADY-ENCRYPTED confidential reward (e.g., private Mystery Box prize)
     *         directly into `player`'s ERC-7984 balance without ever exposing the prize amount.
     */
    function mintEncryptedReward(address player, euint64 encryptedAmount)
        external
        onlyArena
        returns (euint64 minted)
    {
        if (!FHE.isAllowed(encryptedAmount, msg.sender)) {
            revert UnauthorizedCipherHandle(msg.sender);
        }
        minted = _mint(player, encryptedAmount);
        FHE.allowTransient(minted, msg.sender);
    }

    /**
     * @notice Least-privilege homomorphic solvency + reserve-price gate for sealed-bid auctions.
     * @dev Runs entirely inside ciphertext WITHOUT reverting on insufficient balance
     *      (prevents revert-oracle balance probing) and NEVER grants the arena permanent
     *      ACL access to `bidder`'s encrypted balance.
     * @param bidder Address of the player submitting the encrypted bid.
     * @param encryptedBid Ciphertext bid handle (caller must have transient/permanent ACL).
     * @param reservePrice Minimum plaintext reserve price for the property auction.
     * @return validBid Ciphertext equal to `encryptedBid` if affordable & >= reserve, else encrypted `0`.
     */
    function clampAffordableBid(
        address bidder,
        euint64 encryptedBid,
        uint64 reservePrice
    ) external onlyArena returns (euint64 validBid) {
        if (!FHE.isAllowed(encryptedBid, msg.sender)) {
            revert UnauthorizedCipherHandle(msg.sender);
        }
        euint64 bal = confidentialBalanceOf(bidder);
        ebool affordable = FHE.le(encryptedBid, bal);
        ebool meetsReserve = FHE.ge(encryptedBid, FHE.asEuint64(reservePrice));
        validBid = FHE.select(FHE.and(affordable, meetsReserve), encryptedBid, FHE.asEuint64(0));
        FHE.allowTransient(validBid, msg.sender);
    }

    /**
     * @notice Executes an oblivious encrypted player-to-player cDOD settlement (e.g., trap bounty).
     * @dev Requires `from` to have authorized `arena` via ERC-7984 `setOperator(arena, until)`.
     */
    function arenaSettleEncrypted(
        address from,
        address to,
        euint64 encryptedAmount
    ) external onlyArena returns (euint64 transferred) {
        if (!FHE.isAllowed(encryptedAmount, msg.sender)) {
            revert UnauthorizedCipherHandle(msg.sender);
        }
        require(isOperator(from, msg.sender), ERC7984UnauthorizedSpender(from, msg.sender));
        transferred = _transfer(from, to, encryptedAmount);
        FHE.allowTransient(transferred, msg.sender);
    }

    /**
     * @notice Deducts a KMS-verified clearing price or bank fee from `from` to the Monopoly Bank.
     * @dev Requires `from` to have authorized `arena` via ERC-7984 `setOperator(arena, until)`.
     */
    function arenaBurnClearAmount(address from, uint64 clearAmount) external onlyArena returns (euint64 burned) {
        require(isOperator(from, msg.sender), ERC7984UnauthorizedSpender(from, msg.sender));
        burned = _burn(from, FHE.asEuint64(clearAmount));
        FHE.allowTransient(burned, msg.sender);
    }
}

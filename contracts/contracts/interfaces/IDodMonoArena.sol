// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {ebool, euint8, euint64, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/**
 * @title IDodMonoArena
 * @notice Interface, domain types, custom errors, and audit events for DodMono X: Confidential 3D Monopoly on Zama FHEVM.
 */
interface IDodMonoArena {
    enum MatchStatus {
        LOBBY,
        ACTIVE,
        FINISHED
    }

    enum AuctionStatus {
        OPEN,
        AWAITING_SETTLEMENT,
        SETTLED
    }

    // ─── Custom Errors ───────────────────────────────────────────────────────
    error MatchNotFound(uint256 matchId);
    error InvalidMatchStatus(MatchStatus expected, MatchStatus actual);
    error InvalidMaxPlayers(uint8 maxPlayers);
    error AlreadyInMatch(uint256 matchId, address player);
    error MatchFull(uint256 matchId);
    error NotMatchCreator(uint256 matchId, address caller);
    error NotEnoughPlayers(uint256 matchId, uint256 current);
    error NotInMatch(uint256 matchId, address player);
    error NotPlayerTurn(uint256 matchId, address expected, address actual);
    error PendingRollUnsettled(uint256 matchId, uint256 pendingRollId);
    error RollNotFound(uint256 rollId);
    error RollAlreadySettled(uint256 rollId);
    error InvalidTile(uint8 tileId);
    error PropertyAlreadyOwned(uint256 matchId, uint8 tileId);
    error InvalidReservePrice(uint64 reservePrice);
    error InvalidAuctionDuration(uint32 durationSeconds);
    error AuctionNotFound(uint256 auctionId);
    error InvalidAuctionStatus(AuctionStatus expected, AuctionStatus actual);
    error AuctionClosed(uint256 auctionId);
    error AuctionStillOpen(uint256 auctionId, uint64 closesAt);
    error AlreadyBid(uint256 auctionId, address bidder);
    error TrapNotFound(uint256 trapId);
    error CannotProbeOwnTrap(uint256 trapId);
    error TrapAlreadyDisarmed(uint256 trapId);
    error ProbeNotFound(uint256 probeId);
    error ProbeAlreadySettled(uint256 probeId);
    error CardNotFound(uint256 cardHoldId);
    error NotCardOwner(uint256 cardHoldId, address caller);
    error CardAlreadyRevealed(uint256 cardHoldId);
    error CardNotRevealed(uint256 cardHoldId);
    error CardAlreadyClaimed(uint256 cardHoldId);
    error MissionAlreadyRequested(uint256 matchId, address player);
    error MissionNotRequested(uint256 matchId, address player);
    error MissionAlreadySettled(uint256 matchId, address player);

    // ─── Events (emit ciphertext handles for FHE Proof Inspector & Relayer) ──
    event MatchCreated(uint256 indexed matchId, address indexed creator, uint8 maxPlayers, uint64 startingBankroll);
    event PlayerJoined(uint256 indexed matchId, address indexed player, uint8 seatIndex);
    event MatchStarted(uint256 indexed matchId, uint256 playerCount);
    event SecretMissionAssigned(uint256 indexed matchId, address indexed player, bytes32 missionHandle);

    event EncryptedDiceRolled(
        uint256 indexed matchId,
        uint256 indexed rollId,
        address indexed player,
        bytes32 die1Handle,
        bytes32 die2Handle
    );
    event DiceRollSettled(
        uint256 indexed matchId,
        uint256 indexed rollId,
        address indexed player,
        uint8 die1,
        uint8 die2,
        uint8 newPosition,
        bool passedStart,
        bool sentToJail
    );

    event SealedAuctionOpened(
        uint256 indexed auctionId,
        uint256 indexed matchId,
        uint8 tileId,
        uint64 reservePrice,
        uint64 closesAt
    );
    event SealedBidSubmitted(uint256 indexed auctionId, address indexed bidder, bytes32 bidHandle);
    event SealedAuctionFinalized(
        uint256 indexed auctionId,
        bytes32 hasValidBidHandle,
        bytes32 winnerIndexHandle,
        bytes32 clearingPriceHandle
    );
    event SealedAuctionSettled(
        uint256 indexed auctionId,
        bool hasWinner,
        address indexed winner,
        uint64 clearingPrice
    );

    event EncryptedTrapArmed(
        uint256 indexed trapId,
        uint256 indexed matchId,
        address indexed owner,
        bytes32 tileHandle,
        bytes32 bountyHandle
    );
    event TrapProbed(
        uint256 indexed probeId,
        uint256 indexed trapId,
        address indexed victim,
        uint8 landedTile,
        bytes32 hitHandle
    );
    event TrapProbeSettled(
        uint256 indexed probeId,
        uint256 indexed trapId,
        address indexed victim,
        uint8 landedTile,
        bool hit
    );

    event MysteryVaultCardDrawn(
        uint256 indexed cardHoldId,
        uint256 indexed matchId,
        address indexed owner,
        bytes32 cardHandle
    );
    event MysteryVaultCardRevealRequested(uint256 indexed cardHoldId, bytes32 cardHandle);
    event MysteryVaultCardClaimed(
        uint256 indexed cardHoldId,
        address indexed owner,
        uint8 cardId,
        uint64 cdodReward
    );

    event MissionRevealRequested(uint256 indexed matchId, address indexed player, bytes32 missionHandle);
    event MissionRevealSettled(
        uint256 indexed matchId,
        address indexed player,
        uint8 missionId,
        bool achieved,
        uint64 bonusCdod
    );

    event ConfidentialMysteryBoxOpened(
        uint256 indexed boxId,
        uint256 indexed matchId,
        address indexed opener,
        bytes32 tierHandle,
        bytes32 payoutHandle
    );

    // ─── Core Entrypoints ────────────────────────────────────────────────────
    function createMatch(uint8 maxPlayers, uint64 startingBankroll) external returns (uint256 matchId);
    function startSoloMatch(uint64 startingBankroll) external returns (uint256 matchId);
    function joinMatch(uint256 matchId) external;
    function startMatch(uint256 matchId) external;
    function rollEncryptedDice(uint256 matchId) external returns (uint256 rollId);
    function settleDiceRoll(
        uint256 rollId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external;
    function openSealedAuction(
        uint256 matchId,
        uint8 tileId,
        uint64 reservePrice,
        uint32 durationSeconds
    ) external returns (uint256 auctionId);
    function submitSealedBid(
        uint256 auctionId,
        externalEuint64 encryptedBid,
        bytes calldata inputProof
    ) external;
    function finalizeSealedAuction(uint256 auctionId) external;
    function settleSealedAuction(
        uint256 auctionId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external;
    function armEncryptedTrap(
        uint256 matchId,
        externalEuint8 encryptedTile,
        externalEuint64 encryptedBounty,
        bytes calldata inputProof
    ) external returns (uint256 trapId);
    function probeEncryptedTrap(uint256 trapId, uint8 landedTile) external returns (uint256 probeId);
    function settleTrapProbe(
        uint256 probeId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external;
    function drawMysteryVaultCard(uint256 matchId) external returns (uint256 cardHoldId);
    function requestMysteryCardReveal(uint256 cardHoldId) external;
    function claimMysteryVaultCard(
        uint256 cardHoldId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external;
    function requestMissionReveal(uint256 matchId) external;
    function settleMissionReveal(
        uint256 matchId,
        address player,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external;
    function openConfidentialMysteryBox(uint256 matchId) external returns (uint256 boxId);

    // ─── Encrypted View Accessors ────────────────────────────────────────────
    function getSecretMissionHandle(uint256 matchId, address player) external view returns (euint8);
    function getEncryptedBidHandle(uint256 auctionId, address bidder) external view returns (euint64);
    function getTrapTileHandle(uint256 trapId) external view returns (euint8);
    function getMysteryCardHandle(uint256 cardHoldId) external view returns (euint8);
    function getTrapArmedHandle(uint256 trapId) external view returns (ebool);
    function getMysteryBoxHandles(uint256 boxId) external view returns (euint8 tier, euint64 payout);
}

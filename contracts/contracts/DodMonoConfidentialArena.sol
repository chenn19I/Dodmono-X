// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ConfidentialDodToken} from "./ConfidentialDodToken.sol";
import {IDodMonoArena} from "./interfaces/IDodMonoArena.sol";

/**
 * @title DodMonoConfidentialArena
 * @notice On-chain Confidential 3D Monopoly engine built natively for Zama FHEVM (Mainnet Season 5: Confidential Gaming).
 * @dev Implements five confidential gaming pillars impossible on transparent blockchains:
 *      1. ERC-7984 Confidential Banknotes (`cDOD`): encrypted player bankrolls (`euint64`).
 *      2. Verifiably Fair On-Chain Encrypted Dice (`FHE.randEuint8` + `FHE.makePubliclyDecryptable` + `FHE.checkSignatures`).
 *      3. Zero-Leak Sealed-Bid Vickrey (2nd-Price) Property Auctions: homomorphic Top-2 solver with anti-revert-oracle
 *         solvency clamping; losing bids and winner's max willingness-to-pay remain encrypted FOREVER.
 *      4. Fog-of-War Encrypted Shadow Traps: hidden tile coordinates (`euint8`) probed via 1-bit `FHE.eq` reveals;
 *         missing probes never reveal the trap coordinate, while hits pay oblivious encrypted `cDOD` bounties.
 *      5. Private Mystery Vault Cards & Encrypted Secret Missions: dealt via `FHE.randEuint8` with strict owner-only
 *         ACL (`FHE.allow(handle, owner)`) for EIP-712 `userDecrypt`, with KMS-verified deferred reveal on claim.
 */
contract DodMonoConfidentialArena is IDodMonoArena, ZamaEthereumConfig, ReentrancyGuard {
    uint8 public constant BOARD_SIZE = 40;
    uint8 public constant START_TILE = 1;
    uint8 public constant JAIL_TILE = 11;
    uint8 public constant GO_TO_JAIL_TILE = 31;
    uint64 public constant DEFAULT_START_BANKROLL = 15_000;
    uint64 public constant SALARY_CDOD = 2_000;
    uint64 public constant MISSION_BONUS_CDOD = 3_000;
    uint64 public constant MIN_TRAP_BOUNTY = 500;
    uint64 public constant MAX_TRAP_BOUNTY = 2_500;

    // Provable Mystery Box Odds (evaluated homomorphically over [0..99], results strictly private!)
    // Legendary: 5% (< 5) -> +5,000 cDOD | Epic: 15% (5..19) -> +2,500 cDOD
    // Rare:     30% (20..49) -> +1,200 cDOD | Common: 50% (50..99) -> +500 cDOD
    uint8 public constant ODDS_LEGENDARY_CUTOFF = 5;
    uint8 public constant ODDS_EPIC_CUTOFF = 20;
    uint8 public constant ODDS_RARE_CUTOFF = 50;
    uint64 public constant PRIZE_LEGENDARY_CDOD = 5_000;
    uint64 public constant PRIZE_EPIC_CDOD = 2_500;
    uint64 public constant PRIZE_RARE_CDOD = 1_200;
    uint64 public constant PRIZE_COMMON_CDOD = 500;

    ConfidentialDodToken public immutable dodToken;

    uint256 public nextMatchId = 1;
    uint256 public nextRollId = 1;
    uint256 public nextAuctionId = 1;
    uint256 public nextTrapId = 1;
    uint256 public nextProbeId = 1;
    uint256 public nextCardHoldId = 1;
    uint256 public nextMysteryBoxId = 1;

    struct MatchInfo {
        uint256 id;
        address creator;
        MatchStatus status;
        uint8 maxPlayers;
        uint64 startingBankroll;
        uint8 currentTurnIndex;
        uint32 turnNumber;
        uint256 pendingRollId;
        address[] players;
    }

    struct PlayerBoardState {
        bool joined;
        uint8 seatIndex;
        uint8 position;
        uint8 consecutiveDoubles;
        uint8 propertiesOwned;
        uint8 trapsTriggered;
        uint8 auctionsWon;
        bool inJail;
        euint8 secretMission;
        bool missionRevealRequested;
        bool missionSettled;
    }

    struct DiceRollRecord {
        uint256 id;
        uint256 matchId;
        address player;
        euint8 encDie1;
        euint8 encDie2;
        bool settled;
        uint8 die1;
        uint8 die2;
    }

    struct SealedAuction {
        uint256 id;
        uint256 matchId;
        uint8 tileId;
        uint64 reservePrice;
        uint64 closesAt;
        AuctionStatus status;
        uint8 bidCount;
        euint64 highestBid;
        euint64 secondHighestBid;
        euint8 winnerIndex;
        ebool hasValidBid;
        euint64 clearingPrice;
        bool settledHasWinner;
        address settledWinner;
        uint64 settledClearingPrice;
    }

    struct EncryptedTrap {
        uint256 id;
        uint256 matchId;
        address owner;
        euint8 encryptedTile;
        euint64 encryptedBounty;
        ebool armed;
        bool disarmedPublic;
    }

    struct TrapProbeRecord {
        uint256 id;
        uint256 trapId;
        address victim;
        uint8 landedTile;
        ebool encHit;
        bool settled;
        bool hit;
    }

    struct MysteryCardHold {
        uint256 id;
        uint256 matchId;
        address owner;
        euint8 encCardId;
        bool revealRequested;
        bool claimed;
        uint8 revealedCardId;
    }

    struct MysteryBoxPull {
        uint256 id;
        uint256 matchId;
        address opener;
        euint8 encTier;   // 0=Common, 1=Rare, 2=Epic, 3=Legendary (NEVER made publicly decryptable)
        euint64 encPayout; // Encrypted cDOD prize minted obliviously into ERC-7984 balance
    }

    mapping(uint256 => MatchInfo) private _matches;
    mapping(uint256 => mapping(address => PlayerBoardState)) private _playerStates;
    mapping(uint256 => mapping(uint8 => address)) public propertyOwner;
    mapping(uint256 => DiceRollRecord) private _rolls;
    mapping(uint256 => SealedAuction) private _auctions;
    mapping(uint256 => mapping(address => bool)) public hasSubmittedBid;
    mapping(uint256 => mapping(address => euint64)) private _auctionBids;
    mapping(uint256 => EncryptedTrap) private _traps;
    mapping(uint256 => TrapProbeRecord) private _probes;
    mapping(uint256 => MysteryCardHold) private _cardHolds;
    mapping(uint256 => MysteryBoxPull) private _mysteryBoxes;

    constructor(address dodTokenAddress) {
        dodToken = ConfidentialDodToken(dodTokenAddress);
    }

    // =========================================================================
    // 1. MATCH LIFECYCLE & ENCRYPTED SECRET MISSIONS
    // =========================================================================

    function createMatch(uint8 maxPlayers, uint64 startingBankroll) external returns (uint256 matchId) {
        if (maxPlayers < 2 || maxPlayers > 6) revert InvalidMaxPlayers(maxPlayers);
        uint64 bankroll = startingBankroll == 0 ? DEFAULT_START_BANKROLL : startingBankroll;

        matchId = nextMatchId++;
        MatchInfo storage m = _matches[matchId];
        m.id = matchId;
        m.creator = msg.sender;
        m.status = MatchStatus.LOBBY;
        m.maxPlayers = maxPlayers;
        m.startingBankroll = bankroll;
        m.players.push(msg.sender);

        PlayerBoardState storage ps = _playerStates[matchId][msg.sender];
        ps.joined = true;
        ps.seatIndex = 0;
        ps.position = START_TILE;

        emit MatchCreated(matchId, msg.sender, maxPlayers, bankroll);
        emit PlayerJoined(matchId, msg.sender, 0);
    }

    /**
     * @notice Creates and immediately starts a 1-player on-chain confidential match (solo vs bots)
     *         so any single Sepolia wallet can play & verify a full round end-to-end without
     *         requiring a second funded wallet.
     */
    function startSoloMatch(uint64 startingBankroll) external nonReentrant returns (uint256 matchId) {
        uint64 bankroll = startingBankroll == 0 ? DEFAULT_START_BANKROLL : startingBankroll;

        matchId = nextMatchId++;
        MatchInfo storage m = _matches[matchId];
        m.id = matchId;
        m.creator = msg.sender;
        m.status = MatchStatus.ACTIVE;
        m.maxPlayers = 1;
        m.startingBankroll = bankroll;
        m.turnNumber = 1;
        m.currentTurnIndex = 0;
        m.players.push(msg.sender);

        dodToken.mintMatchBankroll(msg.sender, bankroll);

        euint8 mission = FHE.rem(FHE.randEuint8(), 4);
        FHE.allowThis(mission);
        FHE.allow(mission, msg.sender);

        PlayerBoardState storage ps = _playerStates[matchId][msg.sender];
        ps.joined = true;
        ps.seatIndex = 0;
        ps.position = START_TILE;
        ps.secretMission = mission;

        emit MatchCreated(matchId, msg.sender, 1, bankroll);
        emit PlayerJoined(matchId, msg.sender, 0);
        emit SecretMissionAssigned(matchId, msg.sender, FHE.toBytes32(mission));
        emit MatchStarted(matchId, 1);
    }

    function joinMatch(uint256 matchId) external {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.LOBBY) revert InvalidMatchStatus(MatchStatus.LOBBY, m.status);
        if (_playerStates[matchId][msg.sender].joined) revert AlreadyInMatch(matchId, msg.sender);
        if (m.players.length >= m.maxPlayers) revert MatchFull(matchId);

        uint8 seat = uint8(m.players.length);
        m.players.push(msg.sender);

        PlayerBoardState storage ps = _playerStates[matchId][msg.sender];
        ps.joined = true;
        ps.seatIndex = seat;
        ps.position = START_TILE;

        emit PlayerJoined(matchId, msg.sender, seat);
    }

    function startMatch(uint256 matchId) external nonReentrant {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.LOBBY) revert InvalidMatchStatus(MatchStatus.LOBBY, m.status);
        if (msg.sender != m.creator) revert NotMatchCreator(matchId, msg.sender);
        if (m.players.length < 2) revert NotEnoughPlayers(matchId, m.players.length);

        m.status = MatchStatus.ACTIVE;
        m.turnNumber = 1;
        m.currentTurnIndex = 0;

        uint256 count = m.players.length;
        for (uint256 i = 0; i < count; i++) {
            address player = m.players[i];
            dodToken.mintMatchBankroll(player, m.startingBankroll);

            // Deal an encrypted secret victory mission (0..3), readable ONLY by `player` via EIP-712 userDecrypt
            euint8 mission = FHE.rem(FHE.randEuint8(), 4);
            FHE.allowThis(mission);
            FHE.allow(mission, player);

            PlayerBoardState storage ps = _playerStates[matchId][player];
            ps.secretMission = mission;

            emit SecretMissionAssigned(matchId, player, FHE.toBytes32(mission));
        }

        emit MatchStarted(matchId, count);
    }

    // =========================================================================
    // 2. VERIFIABLY FAIR ENCRYPTED DICE (FHE.randEuint8 + KMS checkSignatures)
    // =========================================================================

    function rollEncryptedDice(uint256 matchId) external returns (uint256 rollId) {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.ACTIVE) revert InvalidMatchStatus(MatchStatus.ACTIVE, m.status);
        if (m.pendingRollId != 0) revert PendingRollUnsettled(matchId, m.pendingRollId);

        address expectedPlayer = m.players[m.currentTurnIndex];
        if (msg.sender != expectedPlayer) revert NotPlayerTurn(matchId, expectedPlayer, msg.sender);

        // Threshold FHE randomness: neither block proposer nor host can observe dice faces during generation
        euint8 d1 = FHE.add(FHE.rem(FHE.randEuint8(), 6), FHE.asEuint8(1));
        euint8 d2 = FHE.add(FHE.rem(FHE.randEuint8(), 6), FHE.asEuint8(1));

        FHE.allowThis(d1);
        FHE.allowThis(d2);
        FHE.makePubliclyDecryptable(d1);
        FHE.makePubliclyDecryptable(d2);

        rollId = nextRollId++;
        _rolls[rollId] = DiceRollRecord({
            id: rollId,
            matchId: matchId,
            player: msg.sender,
            encDie1: d1,
            encDie2: d2,
            settled: false,
            die1: 0,
            die2: 0
        });
        m.pendingRollId = rollId;

        emit EncryptedDiceRolled(matchId, rollId, msg.sender, FHE.toBytes32(d1), FHE.toBytes32(d2));
    }

    function settleDiceRoll(
        uint256 rollId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external nonReentrant {
        DiceRollRecord storage r = _rolls[rollId];
        if (r.id == 0) revert RollNotFound(rollId);
        if (r.settled) revert RollAlreadySettled(rollId);

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(r.encDie1);
        handles[1] = FHE.toBytes32(r.encDie2);

        // Cryptographically verify Zama KMS threshold signatures before trusting decrypted dice faces
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        (uint8 d1, uint8 d2) = abi.decode(abiEncodedCleartexts, (uint8, uint8));
        r.settled = true;
        r.die1 = d1;
        r.die2 = d2;

        MatchInfo storage m = _matches[r.matchId];
        m.pendingRollId = 0;

        PlayerBoardState storage ps = _playerStates[r.matchId][r.player];
        bool isDoubles = d1 == d2;
        bool passedStart = false;
        bool sentToJail = false;

        if (isDoubles) {
            ps.consecutiveDoubles += 1;
        } else {
            ps.consecutiveDoubles = 0;
        }

        if (ps.consecutiveDoubles >= 3) {
            ps.position = JAIL_TILE;
            ps.inJail = true;
            ps.consecutiveDoubles = 0;
            sentToJail = true;
        } else {
            uint8 steps = d1 + d2;
            uint16 rawNext = uint16(ps.position) + uint16(steps);
            if (rawNext > BOARD_SIZE) {
                passedStart = true;
                rawNext -= BOARD_SIZE;
                dodToken.mintMatchBankroll(r.player, SALARY_CDOD);
            }
            ps.position = uint8(rawNext);
            if (ps.position == GO_TO_JAIL_TILE) {
                ps.position = JAIL_TILE;
                ps.inJail = true;
                ps.consecutiveDoubles = 0;
                sentToJail = true;
            }
        }

        // Advance turn unless player rolled doubles and was not jailed
        if (!isDoubles || sentToJail) {
            m.currentTurnIndex = uint8((uint256(m.currentTurnIndex) + 1) % m.players.length);
            m.turnNumber += 1;
        }

        emit DiceRollSettled(r.matchId, rollId, r.player, d1, d2, ps.position, passedStart, sentToJail);
    }

    // =========================================================================
    // 3. ZERO-LEAK SEALED-BID VICKREY (2ND-PRICE) PROPERTY AUCTIONS
    // =========================================================================

    function openSealedAuction(
        uint256 matchId,
        uint8 tileId,
        uint64 reservePrice,
        uint32 durationSeconds
    ) external returns (uint256 auctionId) {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.ACTIVE) revert InvalidMatchStatus(MatchStatus.ACTIVE, m.status);
        if (!_playerStates[matchId][msg.sender].joined) revert NotInMatch(matchId, msg.sender);
        if (tileId < 1 || tileId > BOARD_SIZE) revert InvalidTile(tileId);
        if (propertyOwner[matchId][tileId] != address(0)) revert PropertyAlreadyOwned(matchId, tileId);
        if (reservePrice == 0) revert InvalidReservePrice(reservePrice);
        if (durationSeconds < 30) revert InvalidAuctionDuration(durationSeconds);

        auctionId = nextAuctionId++;
        euint64 zero64 = FHE.asEuint64(0);
        euint8 zero8 = FHE.asEuint8(0);
        ebool falseBool = FHE.asEbool(false);

        FHE.allowThis(zero64);
        FHE.allowThis(zero8);
        FHE.allowThis(falseBool);

        SealedAuction storage a = _auctions[auctionId];
        a.id = auctionId;
        a.matchId = matchId;
        a.tileId = tileId;
        a.reservePrice = reservePrice;
        a.closesAt = uint64(block.timestamp + durationSeconds);
        a.status = AuctionStatus.OPEN;
        a.highestBid = zero64;
        a.secondHighestBid = zero64;
        a.winnerIndex = zero8;
        a.hasValidBid = falseBool;
        a.clearingPrice = zero64;

        emit SealedAuctionOpened(auctionId, matchId, tileId, reservePrice, a.closesAt);
    }

    function submitSealedBid(
        uint256 auctionId,
        externalEuint64 encryptedBid,
        bytes calldata inputProof
    ) external nonReentrant {
        SealedAuction storage a = _requireAuction(auctionId);
        if (a.status != AuctionStatus.OPEN) revert InvalidAuctionStatus(AuctionStatus.OPEN, a.status);
        if (block.timestamp > a.closesAt) revert AuctionClosed(auctionId);
        if (!_playerStates[a.matchId][msg.sender].joined) revert NotInMatch(a.matchId, msg.sender);
        if (hasSubmittedBid[auctionId][msg.sender]) revert AlreadyBid(auctionId, msg.sender);

        hasSubmittedBid[auctionId][msg.sender] = true;
        uint8 bidderSeat = _playerStates[a.matchId][msg.sender].seatIndex;

        // Ingest ZK-proven encrypted bid from client
        euint64 rawBid = FHE.fromExternal(encryptedBid, inputProof);
        FHE.allowThis(rawBid);
        FHE.allow(rawBid, msg.sender);
        _auctionBids[auctionId][msg.sender] = rawBid;

        // Anti-revert-oracle solvency & reserve clamping inside ERC-7984 token contract
        FHE.allowTransient(rawBid, address(dodToken));
        euint64 validBid = dodToken.clampAffordableBid(msg.sender, rawBid, a.reservePrice);

        // Homomorphic running Top-2 (Vickrey) ranking entirely in ciphertext
        ebool isPositive = FHE.gt(validBid, FHE.asEuint64(0));
        ebool beatsTop = FHE.and(isPositive, FHE.gt(validBid, a.highestBid));
        ebool beatsSecond = FHE.and(
            isPositive,
            FHE.and(FHE.not(beatsTop), FHE.gt(validBid, a.secondHighestBid))
        );

        a.secondHighestBid = FHE.select(
            beatsTop,
            a.highestBid,
            FHE.select(beatsSecond, validBid, a.secondHighestBid)
        );
        a.highestBid = FHE.select(beatsTop, validBid, a.highestBid);
        a.winnerIndex = FHE.select(beatsTop, FHE.asEuint8(bidderSeat), a.winnerIndex);
        a.hasValidBid = FHE.or(a.hasValidBid, isPositive);

        FHE.allowThis(a.highestBid);
        FHE.allowThis(a.secondHighestBid);
        FHE.allowThis(a.winnerIndex);
        FHE.allowThis(a.hasValidBid);

        a.bidCount += 1;

        emit SealedBidSubmitted(auctionId, msg.sender, FHE.toBytes32(rawBid));
    }

    function finalizeSealedAuction(uint256 auctionId) external {
        SealedAuction storage a = _requireAuction(auctionId);
        if (a.status != AuctionStatus.OPEN) revert InvalidAuctionStatus(AuctionStatus.OPEN, a.status);

        MatchInfo storage m = _matches[a.matchId];
        bool allPlayersBid = a.bidCount >= m.players.length;
        if (!allPlayersBid && block.timestamp <= a.closesAt) {
            revert AuctionStillOpen(auctionId, a.closesAt);
        }

        // Vickrey clearing price = second-highest bid (or reserve price if only 1 valid bidder)
        // Winner's true max bid (`highestBid`) and all losing bids are NEVER made publicly decryptable!
        ebool hasSecond = FHE.gt(a.secondHighestBid, FHE.asEuint64(0));
        euint64 rawClearing = FHE.select(hasSecond, a.secondHighestBid, FHE.asEuint64(a.reservePrice));
        a.clearingPrice = FHE.select(a.hasValidBid, rawClearing, FHE.asEuint64(0));

        FHE.allowThis(a.clearingPrice);
        FHE.makePubliclyDecryptable(a.hasValidBid);
        FHE.makePubliclyDecryptable(a.winnerIndex);
        FHE.makePubliclyDecryptable(a.clearingPrice);

        a.status = AuctionStatus.AWAITING_SETTLEMENT;

        emit SealedAuctionFinalized(
            auctionId,
            FHE.toBytes32(a.hasValidBid),
            FHE.toBytes32(a.winnerIndex),
            FHE.toBytes32(a.clearingPrice)
        );
    }

    function settleSealedAuction(
        uint256 auctionId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external nonReentrant {
        SealedAuction storage a = _requireAuction(auctionId);
        if (a.status != AuctionStatus.AWAITING_SETTLEMENT) {
            revert InvalidAuctionStatus(AuctionStatus.AWAITING_SETTLEMENT, a.status);
        }

        bytes32[] memory handles = new bytes32[](3);
        handles[0] = FHE.toBytes32(a.hasValidBid);
        handles[1] = FHE.toBytes32(a.winnerIndex);
        handles[2] = FHE.toBytes32(a.clearingPrice);

        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        (bool hasWinner, uint8 winnerIdx, uint64 clearPrice) =
            abi.decode(abiEncodedCleartexts, (bool, uint8, uint64));

        a.status = AuctionStatus.SETTLED;
        a.settledHasWinner = hasWinner;
        a.settledClearingPrice = clearPrice;

        MatchInfo storage m = _matches[a.matchId];
        address winner = address(0);
        if (hasWinner && winnerIdx < m.players.length) {
            winner = m.players[winnerIdx];
            a.settledWinner = winner;
            propertyOwner[a.matchId][a.tileId] = winner;

            PlayerBoardState storage ps = _playerStates[a.matchId][winner];
            ps.propertiesOwned += 1;
            ps.auctionsWon += 1;

            if (clearPrice > 0 && dodToken.isOperator(winner, address(this))) {
                dodToken.arenaBurnClearAmount(winner, clearPrice);
            }
        }

        emit SealedAuctionSettled(auctionId, hasWinner, winner, clearPrice);
    }

    // =========================================================================
    // 4. FOG-OF-WAR ENCRYPTED BOARD TRAPS (euint8 HIDDEN TILE + 1-BIT PROBE)
    // =========================================================================

    function armEncryptedTrap(
        uint256 matchId,
        externalEuint8 encryptedTile,
        externalEuint64 encryptedBounty,
        bytes calldata inputProof
    ) external returns (uint256 trapId) {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.ACTIVE) revert InvalidMatchStatus(MatchStatus.ACTIVE, m.status);
        if (!_playerStates[matchId][msg.sender].joined) revert NotInMatch(matchId, msg.sender);

        euint8 rawTile = FHE.fromExternal(encryptedTile, inputProof);
        euint64 rawBounty = FHE.fromExternal(encryptedBounty, inputProof);

        // Homomorphically clamp tile to [1..40] and bounty to [500..2500] without leaking bounds
        ebool validTile = FHE.and(FHE.ge(rawTile, FHE.asEuint8(1)), FHE.le(rawTile, FHE.asEuint8(BOARD_SIZE)));
        euint8 clampedTile = FHE.select(validTile, rawTile, FHE.asEuint8(2));

        euint64 minBounty = FHE.asEuint64(MIN_TRAP_BOUNTY);
        euint64 maxBounty = FHE.asEuint64(MAX_TRAP_BOUNTY);
        euint64 aboveMin = FHE.select(FHE.lt(rawBounty, minBounty), minBounty, rawBounty);
        euint64 clampedBounty = FHE.select(FHE.gt(aboveMin, maxBounty), maxBounty, aboveMin);

        ebool armed = FHE.asEbool(true);

        // Strict least-privilege ACL: ONLY contract + trap owner can ever see the trapped tile!
        FHE.allowThis(clampedTile);
        FHE.allow(clampedTile, msg.sender);
        FHE.allowThis(clampedBounty);
        FHE.allow(clampedBounty, msg.sender);
        FHE.allowThis(armed);

        trapId = nextTrapId++;
        _traps[trapId] = EncryptedTrap({
            id: trapId,
            matchId: matchId,
            owner: msg.sender,
            encryptedTile: clampedTile,
            encryptedBounty: clampedBounty,
            armed: armed,
            disarmedPublic: false
        });

        emit EncryptedTrapArmed(
            trapId,
            matchId,
            msg.sender,
            FHE.toBytes32(clampedTile),
            FHE.toBytes32(clampedBounty)
        );
    }

    function probeEncryptedTrap(uint256 trapId, uint8 landedTile) external nonReentrant returns (uint256 probeId) {
        EncryptedTrap storage t = _traps[trapId];
        if (t.id == 0) revert TrapNotFound(trapId);
        if (t.disarmedPublic) revert TrapAlreadyDisarmed(trapId);
        if (!_playerStates[t.matchId][msg.sender].joined) revert NotInMatch(t.matchId, msg.sender);
        if (msg.sender == t.owner) revert CannotProbeOwnTrap(trapId);
        if (landedTile < 1 || landedTile > BOARD_SIZE) revert InvalidTile(landedTile);

        // Homomorphically test tile collision; only the 1-bit `isHit` result is publicly decryptable
        ebool isHit = FHE.and(t.armed, FHE.eq(t.encryptedTile, FHE.asEuint8(landedTile)));
        euint64 payout = FHE.select(isHit, t.encryptedBounty, FHE.asEuint64(0));

        // Disarm homomorphically on hit, stay armed & secret on miss!
        t.armed = FHE.and(t.armed, FHE.not(isHit));
        FHE.allowThis(t.armed);
        FHE.allowThis(isHit);
        FHE.makePubliclyDecryptable(isHit);

        // Oblivious confidential transfer: moves encrypted `bounty` on hit or encrypted `0` on miss
        if (dodToken.isOperator(msg.sender, address(this))) {
            FHE.allowTransient(payout, address(dodToken));
            dodToken.arenaSettleEncrypted(msg.sender, t.owner, payout);
        }

        probeId = nextProbeId++;
        _probes[probeId] = TrapProbeRecord({
            id: probeId,
            trapId: trapId,
            victim: msg.sender,
            landedTile: landedTile,
            encHit: isHit,
            settled: false,
            hit: false
        });

        emit TrapProbed(probeId, trapId, msg.sender, landedTile, FHE.toBytes32(isHit));
    }

    function settleTrapProbe(
        uint256 probeId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        TrapProbeRecord storage p = _probes[probeId];
        if (p.id == 0) revert ProbeNotFound(probeId);
        if (p.settled) revert ProbeAlreadySettled(probeId);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(p.encHit);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        bool hit = abi.decode(abiEncodedCleartexts, (bool));
        p.settled = true;
        p.hit = hit;

        if (hit) {
            EncryptedTrap storage t = _traps[p.trapId];
            t.disarmedPublic = true;
            _playerStates[t.matchId][t.owner].trapsTriggered += 1;
        }

        emit TrapProbeSettled(probeId, p.trapId, p.victim, p.landedTile, hit);
    }

    // =========================================================================
    // 5. PRIVATE MYSTERY VAULT CARDS & ENCRYPTED SECRET MISSIONS
    // =========================================================================

    function drawMysteryVaultCard(uint256 matchId) external returns (uint256 cardHoldId) {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.ACTIVE) revert InvalidMatchStatus(MatchStatus.ACTIVE, m.status);
        if (!_playerStates[matchId][msg.sender].joined) revert NotInMatch(matchId, msg.sender);

        // Encrypted card in [0..7], readable ONLY by drawer via EIP-712 userDecrypt until revealed
        euint8 cardId = FHE.rem(FHE.randEuint8(), 8);
        FHE.allowThis(cardId);
        FHE.allow(cardId, msg.sender);

        cardHoldId = nextCardHoldId++;
        _cardHolds[cardHoldId] = MysteryCardHold({
            id: cardHoldId,
            matchId: matchId,
            owner: msg.sender,
            encCardId: cardId,
            revealRequested: false,
            claimed: false,
            revealedCardId: 0
        });

        emit MysteryVaultCardDrawn(cardHoldId, matchId, msg.sender, FHE.toBytes32(cardId));
    }

    function requestMysteryCardReveal(uint256 cardHoldId) external {
        MysteryCardHold storage h = _cardHolds[cardHoldId];
        if (h.id == 0) revert CardNotFound(cardHoldId);
        if (msg.sender != h.owner) revert NotCardOwner(cardHoldId, msg.sender);
        if (h.revealRequested) revert CardAlreadyRevealed(cardHoldId);

        h.revealRequested = true;
        FHE.makePubliclyDecryptable(h.encCardId);

        emit MysteryVaultCardRevealRequested(cardHoldId, FHE.toBytes32(h.encCardId));
    }

    function claimMysteryVaultCard(
        uint256 cardHoldId,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external nonReentrant {
        MysteryCardHold storage h = _cardHolds[cardHoldId];
        if (h.id == 0) revert CardNotFound(cardHoldId);
        if (!h.revealRequested) revert CardNotRevealed(cardHoldId);
        if (h.claimed) revert CardAlreadyClaimed(cardHoldId);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(h.encCardId);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        uint8 cardId = abi.decode(abiEncodedCleartexts, (uint8));
        h.claimed = true;
        h.revealedCardId = cardId;

        uint64 reward = _mysteryCardCdodReward(cardId);
        if (reward > 0) {
            dodToken.mintMatchBankroll(h.owner, reward);
        }

        emit MysteryVaultCardClaimed(cardHoldId, h.owner, cardId, reward);
    }

    function requestMissionReveal(uint256 matchId) external {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status == MatchStatus.LOBBY) revert InvalidMatchStatus(MatchStatus.ACTIVE, m.status);
        PlayerBoardState storage ps = _playerStates[matchId][msg.sender];
        if (!ps.joined) revert NotInMatch(matchId, msg.sender);
        if (ps.missionRevealRequested) revert MissionAlreadyRequested(matchId, msg.sender);

        ps.missionRevealRequested = true;
        FHE.makePubliclyDecryptable(ps.secretMission);

        emit MissionRevealRequested(matchId, msg.sender, FHE.toBytes32(ps.secretMission));
    }

    function settleMissionReveal(
        uint256 matchId,
        address player,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external nonReentrant {
        _requireMatch(matchId);
        PlayerBoardState storage ps = _playerStates[matchId][player];
        if (!ps.joined) revert NotInMatch(matchId, player);
        if (!ps.missionRevealRequested) revert MissionNotRequested(matchId, player);
        if (ps.missionSettled) revert MissionAlreadySettled(matchId, player);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(ps.secretMission);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        uint8 missionId = abi.decode(abiEncodedCleartexts, (uint8));
        ps.missionSettled = true;

        bool achieved = _isMissionAchieved(ps, missionId);
        uint64 bonus = achieved ? MISSION_BONUS_CDOD : 0;
        if (bonus > 0) {
            dodToken.mintMatchBankroll(player, bonus);
        }

        emit MissionRevealSettled(matchId, player, missionId, achieved, bonus);
    }

    /**
     * @notice Provable Odds, Private Results: opens an encrypted Mystery Vault Box.
     * @dev Odds are publicly auditable in bytecode (5% Legendary / 15% Epic / 30% Rare / 50% Common),
     *      but the random roll (`FHE.randEuint8`), resulting tier (`euint8`), and minted ERC-7984 `cDOD`
     *      payout (`euint64`) are computed 100% homomorphically and NEVER revealed publicly!
     *      Only `msg.sender` receives ACL (`FHE.allow`) to privately decrypt their pull via EIP-712.
     */
    function openConfidentialMysteryBox(uint256 matchId) external nonReentrant returns (uint256 boxId) {
        MatchInfo storage m = _requireMatch(matchId);
        if (m.status != MatchStatus.ACTIVE) revert InvalidMatchStatus(MatchStatus.ACTIVE, m.status);
        if (!_playerStates[matchId][msg.sender].joined) revert NotInMatch(matchId, msg.sender);

        // Uniform roll in [0..99] via threshold FHE randomness
        euint8 roll100 = FHE.rem(FHE.randEuint8(), 100);

        ebool isLegendary = FHE.lt(roll100, FHE.asEuint8(ODDS_LEGENDARY_CUTOFF));
        ebool isEpic = FHE.and(FHE.not(isLegendary), FHE.lt(roll100, FHE.asEuint8(ODDS_EPIC_CUTOFF)));
        ebool isRare = FHE.and(
            FHE.not(FHE.lt(roll100, FHE.asEuint8(ODDS_EPIC_CUTOFF))),
            FHE.lt(roll100, FHE.asEuint8(ODDS_RARE_CUTOFF))
        );

        // Tier: 3=Legendary (5%), 2=Epic (15%), 1=Rare (30%), 0=Common (50%)
        euint8 tier = FHE.select(
            isLegendary,
            FHE.asEuint8(3),
            FHE.select(isEpic, FHE.asEuint8(2), FHE.select(isRare, FHE.asEuint8(1), FHE.asEuint8(0)))
        );

        euint64 payout = FHE.select(
            isLegendary,
            FHE.asEuint64(PRIZE_LEGENDARY_CDOD),
            FHE.select(
                isEpic,
                FHE.asEuint64(PRIZE_EPIC_CDOD),
                FHE.select(isRare, FHE.asEuint64(PRIZE_RARE_CDOD), FHE.asEuint64(PRIZE_COMMON_CDOD))
            )
        );

        // Strict owner-only ACL — NEVER made publicly decryptable!
        FHE.allowThis(tier);
        FHE.allow(tier, msg.sender);
        FHE.allowThis(payout);
        FHE.allow(payout, msg.sender);

        // Obliviously mint encrypted ERC-7984 cDOD prize directly into opener's confidential balance
        FHE.allowTransient(payout, address(dodToken));
        dodToken.mintEncryptedReward(msg.sender, payout);

        boxId = nextMysteryBoxId++;
        _mysteryBoxes[boxId] = MysteryBoxPull({
            id: boxId,
            matchId: matchId,
            opener: msg.sender,
            encTier: tier,
            encPayout: payout
        });

        emit ConfidentialMysteryBoxOpened(boxId, matchId, msg.sender, FHE.toBytes32(tier), FHE.toBytes32(payout));
    }

    // =========================================================================
    // VIEW ACCESSORS
    // =========================================================================

    function getMatchInfo(uint256 matchId)
        external
        view
        returns (
            address creator,
            MatchStatus status,
            uint8 maxPlayers,
            uint64 startingBankroll,
            uint8 currentTurnIndex,
            uint32 turnNumber,
            uint256 pendingRollId,
            address[] memory players
        )
    {
        MatchInfo storage m = _requireMatch(matchId);
        return (
            m.creator,
            m.status,
            m.maxPlayers,
            m.startingBankroll,
            m.currentTurnIndex,
            m.turnNumber,
            m.pendingRollId,
            m.players
        );
    }

    function getPlayerBoardState(uint256 matchId, address player)
        external
        view
        returns (
            bool joined,
            uint8 seatIndex,
            uint8 position,
            uint8 propertiesOwned,
            uint8 trapsTriggered,
            uint8 auctionsWon,
            bool inJail,
            bool missionSettled
        )
    {
        PlayerBoardState storage ps = _playerStates[matchId][player];
        return (
            ps.joined,
            ps.seatIndex,
            ps.position,
            ps.propertiesOwned,
            ps.trapsTriggered,
            ps.auctionsWon,
            ps.inJail,
            ps.missionSettled
        );
    }

    function getAuctionPublicSummary(uint256 auctionId)
        external
        view
        returns (
            uint256 matchId,
            uint8 tileId,
            uint64 reservePrice,
            uint64 closesAt,
            AuctionStatus status,
            uint8 bidCount,
            bool settledHasWinner,
            address settledWinner,
            uint64 settledClearingPrice
        )
    {
        SealedAuction storage a = _requireAuction(auctionId);
        return (
            a.matchId,
            a.tileId,
            a.reservePrice,
            a.closesAt,
            a.status,
            a.bidCount,
            a.settledHasWinner,
            a.settledWinner,
            a.settledClearingPrice
        );
    }

    function getSecretMissionHandle(uint256 matchId, address player) external view returns (euint8) {
        return _playerStates[matchId][player].secretMission;
    }

    function getEncryptedBidHandle(uint256 auctionId, address bidder) external view returns (euint64) {
        return _auctionBids[auctionId][bidder];
    }

    function getTrapTileHandle(uint256 trapId) external view returns (euint8) {
        return _traps[trapId].encryptedTile;
    }

    function getTrapArmedHandle(uint256 trapId) external view returns (ebool) {
        return _traps[trapId].armed;
    }

    function getMysteryCardHandle(uint256 cardHoldId) external view returns (euint8) {
        return _cardHolds[cardHoldId].encCardId;
    }

    function getMysteryBoxHandles(uint256 boxId) external view returns (euint8 tier, euint64 payout) {
        MysteryBoxPull storage b = _mysteryBoxes[boxId];
        return (b.encTier, b.encPayout);
    }

    // =========================================================================
    // INTERNAL HELPERS
    // =========================================================================

    function _requireMatch(uint256 matchId) private view returns (MatchInfo storage m) {
        m = _matches[matchId];
        if (m.id == 0) revert MatchNotFound(matchId);
    }

    function _requireAuction(uint256 auctionId) private view returns (SealedAuction storage a) {
        a = _auctions[auctionId];
        if (a.id == 0) revert AuctionNotFound(auctionId);
    }

    function _mysteryCardCdodReward(uint8 cardId) private pure returns (uint64) {
        if (cardId == 1) return 1_500; // Shadow Rent Ambush
        if (cardId == 2) return 1_200; // ZK Tax Shelter
        if (cardId == 3) return 1_000; // Vickrey Clearing Rebate
        if (cardId == 5) return 1_800; // ERC-7984 Vault Dividend
        if (cardId == 7) return 2_200; // Lattice Overclock
        return 0;
    }

    function _isMissionAchieved(PlayerBoardState storage ps, uint8 missionId) private view returns (bool) {
        if (missionId == 0) return ps.propertiesOwned >= 2;
        if (missionId == 1) return ps.auctionsWon >= 1;
        if (missionId == 2) return ps.trapsTriggered >= 1;
        return ps.propertiesOwned >= 1 || ps.auctionsWon >= 1;
    }
}

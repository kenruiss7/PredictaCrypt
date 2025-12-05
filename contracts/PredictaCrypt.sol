pragma solidity ^0.8.24;
import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PredictaCryptFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public isProvider;
    bool public paused;
    uint256 public cooldownSeconds;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;

    uint256 public currentBatchId;
    mapping(uint256 => bool) public batchClosed;

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    mapping(uint256 => euint32) public encryptedTotalStakes;
    mapping(uint256 => mapping(uint256 => euint32)) public encryptedStakesForOutcome; // batchId => outcomeId => stake
    mapping(uint256 => mapping(uint256 => euint32)) public encryptedCountsForOutcome; // batchId => outcomeId => count
    mapping(uint256 => uint256) public numOutcomesForBatch; // batchId => numOutcomes

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused(address account);
    event Unpaused(address account);
    event CooldownSecondsSet(uint256 oldCooldownSeconds, uint256 newCooldownSeconds);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event PredictionSubmitted(address indexed user, uint256 indexed batchId, uint256 indexed outcomeId, bytes32 encryptedStakeCt);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, bytes32 stateHash);
    event DecryptionCompleted(uint256 indexed requestId, uint256 indexed batchId, uint256[] outcomes, uint256[] totalStakes, uint256[] counts);

    error NotOwner();
    error NotProvider();
    error PausedError();
    error CooldownActive();
    error BatchClosedError();
    error InvalidBatch();
    error InvalidOutcome();
    error ReplayError();
    error StateMismatchError();
    error ProofVerificationFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert PausedError();
        _;
    }

    modifier respectCooldown(address user) {
        if (block.timestamp < lastSubmissionTime[user] + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function transferOwnership(address newOwner) public onlyOwner {
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function addProvider(address provider) public onlyOwner {
        isProvider[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) public onlyOwner {
        isProvider[provider] = false;
        emit ProviderRemoved(provider);
    }

    function setPaused(bool _paused) public onlyOwner {
        if (_paused) {
            paused = true;
            emit Paused(msg.sender);
        } else {
            paused = false;
            emit Unpaused(msg.sender);
        }
    }

    function setCooldownSeconds(uint256 newCooldownSeconds) public onlyOwner {
        emit CooldownSecondsSet(cooldownSeconds, newCooldownSeconds);
        cooldownSeconds = newCooldownSeconds;
    }

    function openBatch() public onlyOwner whenNotPaused {
        currentBatchId++;
        batchClosed[currentBatchId] = false;
        encryptedTotalStakes[currentBatchId] = FHE.asEuint32(0);
        emit BatchOpened(currentBatchId);
    }

    function closeBatch(uint256 batchId) public onlyOwner {
        if (!batchClosed[batchId]) {
            batchClosed[batchId] = true;
            emit BatchClosed(batchId);
        }
    }

    function submitPrediction(
        uint256 batchId,
        uint256 outcomeId,
        bytes32 encryptedStakeCt
    ) external onlyProvider whenNotPaused respectCooldown(msg.sender) {
        if (batchClosed[batchId]) revert BatchClosedError();
        if (batchId == 0) revert InvalidBatch();
        if (outcomeId >= type(uint32).max) revert InvalidOutcome(); // Max 2^32-1 outcomes

        euint32 memory stake = euint32.wrap(encryptedStakeCt);
        _initIfNeeded(stake);

        euint32 memory currentTotalStakes = encryptedTotalStakes[batchId];
        encryptedTotalStakes[batchId] = currentTotalStakes.add(stake);

        euint32 memory currentStakesForOutcome = encryptedStakesForOutcome[batchId][outcomeId];
        encryptedStakesForOutcome[batchId][outcomeId] = currentStakesForOutcome.add(stake);

        euint32 memory currentCountsForOutcome = encryptedCountsForOutcome[batchId][outcomeId];
        encryptedCountsForOutcome[batchId][outcomeId] = currentCountsForOutcome.add(FHE.asEuint32(1));

        if (outcomeId >= numOutcomesForBatch[batchId]) {
            numOutcomesForBatch[batchId] = outcomeId + 1;
        }

        lastSubmissionTime[msg.sender] = block.timestamp;
        emit PredictionSubmitted(msg.sender, batchId, outcomeId, encryptedStakeCt);
    }

    function requestBatchDecryption(uint256 batchId) external onlyOwner whenNotPaused {
        if (batchId == 0 || !batchClosed[batchId]) revert InvalidBatch();
        if (block.timestamp < lastDecryptionRequestTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }

        uint256 numOutcomes = numOutcomesForBatch[batchId];
        uint256 ctsLength = 2 + 2 * numOutcomes; // totalStakes + numOutcomes + (stake_outcome_i + count_outcome_i) * numOutcomes
        bytes32[] memory cts = new bytes32[](ctsLength);

        cts[0] = encryptedTotalStakes[batchId].toBytes32();
        cts[1] = FHE.asEuint32(uint32(numOutcomes)).toBytes32(); // Store numOutcomes as euint32

        for (uint256 i = 0; i < numOutcomes; i++) {
            cts[2 + 2 * i] = encryptedStakesForOutcome[batchId][i].toBytes32();
            cts[3 + 2 * i] = encryptedCountsForOutcome[batchId][i].toBytes32();
        }

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);
        decryptionContexts[requestId] = DecryptionContext({ batchId: batchId, stateHash: stateHash, processed: false });
        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        emit DecryptionRequested(requestId, batchId, stateHash);
    }

    function myCallback(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        if (decryptionContexts[requestId].processed) revert ReplayError();
        DecryptionContext memory ctx = decryptionContexts[requestId];

        uint256 numOutcomes = numOutcomesForBatch[ctx.batchId];
        uint256 ctsLength = 2 + 2 * numOutcomes;
        bytes32[] memory cts = new bytes32[](ctsLength);

        cts[0] = encryptedTotalStakes[ctx.batchId].toBytes32();
        cts[1] = FHE.asEuint32(uint32(numOutcomes)).toBytes32();

        for (uint256 i = 0; i < numOutcomes; i++) {
            cts[2 + 2 * i] = encryptedStakesForOutcome[ctx.batchId][i].toBytes32();
            cts[3 + 2 * i] = encryptedCountsForOutcome[ctx.batchId][i].toBytes32();
        }
        
        bytes32 currentHash = _hashCiphertexts(cts);
        if (currentHash != ctx.stateHash) revert StateMismatchError();
        if (!FHE.checkSignatures(requestId, cleartexts, proof)) revert ProofVerificationFailed();

        uint256 totalStakesCleartext = abi.decode(cleartexts, (uint256));
        cleartexts = cleartexts[32:]; // Advance pointer

        uint256 numOutcomesCleartext = abi.decode(cleartexts, (uint256));
        cleartexts = cleartexts[32:]; // Advance pointer
        if (numOutcomesCleartext != numOutcomes) revert ProofVerificationFailed(); // Consistency check

        uint256[] memory outcomes = new uint256[](numOutcomes);
        uint256[] memory stakes = new uint256[](numOutcomes);
        uint256[] memory counts = new uint256[](numOutcomes);

        for (uint256 i = 0; i < numOutcomes; i++) {
            stakes[i] = abi.decode(cleartexts, (uint256));
            cleartexts = cleartexts[32:];
            counts[i] = abi.decode(cleartexts, (uint256));
            cleartexts = cleartexts[32:];
            outcomes[i] = i; // Outcome ID
        }
        
        decryptionContexts[requestId].processed = true;
        emit DecryptionCompleted(requestId, ctx.batchId, outcomes, stakes, counts);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 memory x) internal {
        if (!x.isInitialized()) {
            x.init();
        }
    }

    function _requireInitialized(euint32 memory x) internal pure {
        if (!x.isInitialized()) revert("FHE: not initialized");
    }
}
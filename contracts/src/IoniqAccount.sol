// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {WebAuthnLib} from "./lib/WebAuthnLib.sol";

/// @title IoniqAccount
/// @notice A user's ioniq wallet. One EIP-1167 clone per user, created by IoniqFactory.
///
///   - Owner: the P-256 public key of the user's passkey (Face ID / fingerprint). Full control.
///   - Session keys: P-256 keys kept non-extractable on the user's device, used by the AI assistant.
///     They can only move tUSD8 to people, invoices and groups, within a per-payment cap, a daily cap
///     and an expiry, and the owner can revoke one or all of them instantly.
///   - Schedules: recurring payments. Anyone (a keeper) may trigger a due run; the contract enforces
///     payee, amount, interval and number of runs.
///
///   Nobody pays gas from this account: a relayer submits the signed calls.
contract IoniqAccount is Initializable {
    using SafeERC20 for IERC20;

    struct Call {
        address target;
        uint256 value;
        bytes data;
    }

    struct Session {
        bytes32 qx;
        bytes32 qy;
        uint128 perTxCap;
        uint128 dailyCap;
        uint128 spentToday;
        uint64 day;
        uint64 expiresAt;
        uint64 epoch;
    }

    struct Schedule {
        address payee;
        uint128 amount;
        uint64 interval;
        uint64 nextRun;
        uint32 runsLeft;
    }

    /// Longest a session key may live. Least privilege: the assistant's power always runs out.
    uint64 public constant MAX_SESSION_DURATION = 30 days;
    /// Shortest schedule interval (keeps a keeper from draining a misconfigured schedule quickly).
    uint64 public constant MIN_SCHEDULE_INTERVAL = 60;

    bytes32 private constant PASSKEY_TAG = keccak256("ioniq.passkey.v1");
    bytes32 private constant SESSION_TAG = keccak256("ioniq.session.v1");

    IERC20 public immutable token;
    address public immutable invoices;
    address public immutable groups;

    bytes32 public ownerX;
    bytes32 public ownerY;
    /// Shared by passkey and session calls, so every signature is single-use.
    uint256 public nonce;
    /// Bumped by revokeAllSessions: every session granted under an older epoch stops working.
    uint64 public sessionEpoch;
    mapping(bytes32 keyId => Session) internal _sessions;
    Schedule[] internal _schedules;

    event OwnerSet(bytes32 qx, bytes32 qy);
    event Executed(uint256 indexed nonce, bytes32 indexed sessionKeyId);
    event PaymentSent(address indexed to, uint256 amount, string memo);
    event SessionGranted(bytes32 indexed keyId, uint128 perTxCap, uint128 dailyCap, uint64 expiresAt);
    event SessionRevoked(bytes32 indexed keyId);
    event AllSessionsRevoked(uint64 newEpoch);
    event ScheduleAdded(
        uint256 indexed id, address indexed payee, uint128 amount, uint64 interval, uint64 firstRun, uint32 runs, string memo
    );
    event ScheduleCancelled(uint256 indexed id);
    event ScheduleRun(uint256 indexed id, address indexed payee, uint128 amount, uint32 runsLeft);

    error InvalidKey();
    error BadSignature();
    error Expired();
    error OnlySelf();
    error CallFailed(uint256 index);
    error SessionInactive();
    error CallNotAllowed(uint256 index);
    error OverPerPaymentLimit(uint256 amount, uint256 limit);
    error OverDailyLimit(uint256 wouldSpend, uint256 limit);
    error SessionTooLong();
    error InvalidSchedule();
    error UnknownSchedule();
    error ScheduleInactive();
    error ScheduleNotDue(uint64 nextRun);

    modifier onlySelf() {
        if (msg.sender != address(this)) revert OnlySelf();
        _;
    }

    constructor(IERC20 token_, address invoices_, address groups_) {
        token = token_;
        invoices = invoices_;
        groups = groups_;
        _disableInitializers();
    }

    /// @notice Called once by IoniqFactory in the same transaction that creates the clone.
    function initialize(bytes32 qx, bytes32 qy) external initializer {
        if (!P256.isValidPublicKey(qx, qy)) revert InvalidKey();
        ownerX = qx;
        ownerY = qy;
        emit OwnerSet(qx, qy);
    }

    // ---------------------------------------------------------------- passkey (full control)

    /// @notice The WebAuthn challenge the passkey must sign for `calls`.
    function passkeyChallenge(Call[] calldata calls, uint256 deadline) public view returns (bytes32) {
        return keccak256(
            abi.encode(PASSKEY_TAG, block.chainid, address(this), nonce, deadline, keccak256(abi.encode(calls)))
        );
    }

    /// @notice Runs `calls` from this account, authorized by the owner's passkey. Anyone may submit.
    function executeWithPasskey(Call[] calldata calls, uint256 deadline, WebAuthnLib.Assertion calldata auth)
        external
    {
        if (block.timestamp > deadline) revert Expired();
        if (!WebAuthnLib.verify(passkeyChallenge(calls, deadline), auth, ownerX, ownerY)) revert BadSignature();
        uint256 n = nonce++;
        _executeBatch(calls);
        emit Executed(n, bytes32(0));
    }

    // ---------------------------------------------------------------- session keys (AI assistant)

    /// @notice The digest a session key signs (with WebCrypto ECDSA P-256 / SHA-256) for `calls`.
    function sessionDigest(bytes32 keyId, Call[] calldata calls, uint256 deadline) public view returns (bytes32) {
        return keccak256(
            abi.encode(SESSION_TAG, block.chainid, address(this), keyId, nonce, deadline, keccak256(abi.encode(calls)))
        );
    }

    /// @notice Runs `calls` authorized by a session key, within that session's policy.
    /// @dev The key signs sha256(sessionDigest), which is what WebCrypto's ECDSA/SHA-256 produces when
    ///      given the 32-byte digest as data. Allowed calls:
    ///        - this.transferWithMemo(to, amount, memo)            amount counts toward the caps
    ///        - token.transfer(to, amount)                         amount counts
    ///        - token.approve(invoices | groups, amount)           amount counts
    ///        - any call to invoices or groups                     they can only pull what was approved
    ///      Allowances to invoices and groups are zeroed before and after, so a session can only spend
    ///      what it approved (and paid for in caps) inside the same batch.
    function executeWithSession(bytes32 keyId, Call[] calldata calls, uint256 deadline, bytes32 r, bytes32 s)
        external
    {
        if (block.timestamp > deadline) revert Expired();
        Session storage ses = _sessions[keyId];
        if (ses.expiresAt <= block.timestamp || ses.epoch != sessionEpoch) revert SessionInactive();
        bytes32 h = sha256(abi.encodePacked(sessionDigest(keyId, calls, deadline)));
        if (!P256.verify(h, r, s, ses.qx, ses.qy)) revert BadSignature();
        uint256 n = nonce++;

        uint256 spend = _checkSessionCalls(calls);
        if (spend > ses.perTxCap) revert OverPerPaymentLimit(spend, ses.perTxCap);
        uint64 today = uint64(block.timestamp / 1 days);
        uint256 spentToday = ses.day == today ? ses.spentToday : 0;
        if (spentToday + spend > ses.dailyCap) revert OverDailyLimit(spentToday + spend, ses.dailyCap);
        ses.day = today;
        ses.spentToday = uint128(spentToday + spend);

        _clearAllowances();
        _executeBatch(calls);
        _clearAllowances();
        emit Executed(n, keyId);
    }

    /// @notice Lets the assistant's key `(qx, qy)` spend up to `perTxCap` per batch and `dailyCap` per
    ///         UTC day until `expiresAt`. Granting the same key again replaces its policy.
    function grantSession(bytes32 qx, bytes32 qy, uint128 perTxCap, uint128 dailyCap, uint64 expiresAt)
        external
        onlySelf
        returns (bytes32 keyId)
    {
        if (!P256.isValidPublicKey(qx, qy)) revert InvalidKey();
        if (expiresAt <= block.timestamp) revert Expired();
        if (expiresAt > block.timestamp + MAX_SESSION_DURATION) revert SessionTooLong();
        keyId = sessionKeyId(qx, qy);
        _sessions[keyId] = Session({
            qx: qx,
            qy: qy,
            perTxCap: perTxCap,
            dailyCap: dailyCap,
            spentToday: 0,
            day: 0,
            expiresAt: expiresAt,
            epoch: sessionEpoch
        });
        emit SessionGranted(keyId, perTxCap, dailyCap, expiresAt);
    }

    function revokeSession(bytes32 keyId) external onlySelf {
        delete _sessions[keyId];
        emit SessionRevoked(keyId);
    }

    /// @notice Kill switch: every session key stops working at once.
    function revokeAllSessions() external onlySelf {
        emit AllSessionsRevoked(++sessionEpoch);
    }

    function sessionKeyId(bytes32 qx, bytes32 qy) public pure returns (bytes32) {
        return keccak256(abi.encode(qx, qy));
    }

    function getSession(bytes32 keyId) external view returns (Session memory) {
        return _sessions[keyId];
    }

    /// @notice What the assistant can still do with `keyId` right now.
    function sessionStatus(bytes32 keyId)
        external
        view
        returns (bool active, uint256 perTxCap, uint256 remainingToday, uint64 expiresAt)
    {
        Session storage ses = _sessions[keyId];
        active = ses.expiresAt > block.timestamp && ses.epoch == sessionEpoch;
        if (!active) return (false, 0, 0, ses.expiresAt);
        uint256 spentToday = ses.day == uint64(block.timestamp / 1 days) ? ses.spentToday : 0;
        return (true, ses.perTxCap, ses.dailyCap - spentToday, ses.expiresAt);
    }

    // ---------------------------------------------------------------- payments

    /// @notice Pays `to` with a note that shows up in both people's activity.
    function transferWithMemo(address to, uint256 amount, string calldata memo) external onlySelf {
        token.safeTransfer(to, amount);
        emit PaymentSent(to, amount, memo);
    }

    // ---------------------------------------------------------------- recurring payments

    function addSchedule(address payee, uint128 amount, uint64 interval, uint64 firstRun, uint32 runs, string calldata memo)
        external
        onlySelf
        returns (uint256 id)
    {
        if (payee == address(0) || amount == 0 || runs == 0 || interval < MIN_SCHEDULE_INTERVAL) {
            revert InvalidSchedule();
        }
        if (firstRun < block.timestamp) firstRun = uint64(block.timestamp);
        id = _schedules.length;
        _schedules.push(Schedule({payee: payee, amount: amount, interval: interval, nextRun: firstRun, runsLeft: runs}));
        emit ScheduleAdded(id, payee, amount, interval, firstRun, runs, memo);
    }

    function cancelSchedule(uint256 id) external onlySelf {
        if (id >= _schedules.length) revert UnknownSchedule();
        _schedules[id].runsLeft = 0;
        emit ScheduleCancelled(id);
    }

    /// @notice Pays a due schedule. Anyone may call it; missed runs are skipped, never paid in a burst.
    function runSchedule(uint256 id) external {
        if (id >= _schedules.length) revert UnknownSchedule();
        Schedule storage sc = _schedules[id];
        if (sc.runsLeft == 0) revert ScheduleInactive();
        if (block.timestamp < sc.nextRun) revert ScheduleNotDue(sc.nextRun);
        uint64 next = sc.nextRun + sc.interval;
        if (next <= block.timestamp) next = uint64(block.timestamp) + sc.interval;
        sc.nextRun = next;
        unchecked {
            --sc.runsLeft;
        }
        token.safeTransfer(sc.payee, sc.amount);
        emit ScheduleRun(id, sc.payee, sc.amount, sc.runsLeft);
    }

    function getSchedule(uint256 id) external view returns (Schedule memory) {
        if (id >= _schedules.length) revert UnknownSchedule();
        return _schedules[id];
    }

    function scheduleCount() external view returns (uint256) {
        return _schedules.length;
    }

    // ---------------------------------------------------------------- internals

    function _checkSessionCalls(Call[] calldata calls) internal view returns (uint256 spend) {
        for (uint256 i; i < calls.length; ++i) {
            Call calldata c = calls[i];
            if (c.value != 0 || c.data.length < 4) revert CallNotAllowed(i);
            bytes4 sel = bytes4(c.data[:4]);
            if (c.target == address(this)) {
                if (sel != this.transferWithMemo.selector) revert CallNotAllowed(i);
                (, uint256 amount,) = abi.decode(c.data[4:], (address, uint256, string));
                spend += amount;
            } else if (c.target == address(token)) {
                if (sel == IERC20.transfer.selector) {
                    (, uint256 amount) = abi.decode(c.data[4:], (address, uint256));
                    spend += amount;
                } else if (sel == IERC20.approve.selector) {
                    (address spender, uint256 amount) = abi.decode(c.data[4:], (address, uint256));
                    if (spender != invoices && spender != groups) revert CallNotAllowed(i);
                    spend += amount;
                } else {
                    revert CallNotAllowed(i);
                }
            } else if (c.target != invoices && c.target != groups) {
                revert CallNotAllowed(i);
            }
        }
    }

    function _clearAllowances() internal {
        if (token.allowance(address(this), invoices) != 0) token.forceApprove(invoices, 0);
        if (token.allowance(address(this), groups) != 0) token.forceApprove(groups, 0);
    }

    function _executeBatch(Call[] calldata calls) internal {
        for (uint256 i; i < calls.length; ++i) {
            (bool ok, bytes memory ret) = calls[i].target.call{value: calls[i].value}(calls[i].data);
            if (!ok) {
                if (ret.length == 0) revert CallFailed(i);
                assembly ("memory-safe") {
                    revert(add(ret, 0x20), mload(ret))
                }
            }
        }
    }
}

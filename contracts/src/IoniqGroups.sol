// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title IoniqGroups
/// @notice Group money in tUSD8.
///
///   Split a bill: someone paid (the payee). Each member owes a share and pays it straight to the
///   payee; the contract tracks who has paid. It never holds the money.
///
///   Shared pot: friends chip in toward a goal before a deadline. The contract holds the money. Once
///   the goal is reached anyone can release it to the beneficiary; if the deadline passes first, each
///   contributor takes their own money back.
contract IoniqGroups {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_MEMBERS = 20;

    struct Split {
        address organizer;
        address payee;
        uint128 total;
        uint128 paidTotal;
        uint32 memberCount;
        uint32 paidCount;
    }

    struct Pot {
        address organizer;
        address beneficiary;
        uint128 goal;
        uint128 raised;
        uint64 deadline;
        bool released;
    }

    IERC20 public immutable token;

    mapping(bytes32 id => Split) internal _splits;
    mapping(bytes32 id => mapping(address member => uint128)) public shareOf;
    mapping(bytes32 id => mapping(address member => bool)) public hasPaid;

    mapping(bytes32 id => Pot) internal _pots;
    mapping(bytes32 id => mapping(address contributor => uint128)) public contributed;

    event SplitCreated(
        bytes32 indexed id,
        address indexed organizer,
        address indexed payee,
        uint128 total,
        address[] members,
        uint128[] shares,
        string memo
    );
    event SharePaid(bytes32 indexed id, address indexed member, address indexed payee, uint128 amount);
    event PotCreated(
        bytes32 indexed id,
        address indexed organizer,
        address indexed beneficiary,
        uint128 goal,
        uint64 deadline,
        string memo
    );
    event Contributed(bytes32 indexed id, address indexed contributor, uint128 amount, uint128 raised);
    event PotReleased(bytes32 indexed id, address indexed beneficiary, uint128 amount);
    event Refunded(bytes32 indexed id, address indexed contributor, uint128 amount);

    error InvalidSplit();
    error AlreadyExists();
    error NotMember();
    error AlreadyPaid();
    error InvalidPot();
    error UnknownPot();
    error PotClosed();
    error GoalNotReached();
    error RefundNotAvailable();
    error NothingToRefund();

    constructor(IERC20 token_) {
        token = token_;
    }

    // ---------------------------------------------------------------- split a bill

    function splitId(address organizer, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode("ioniq.split", organizer, salt));
    }

    function createSplit(
        bytes32 salt,
        address payee,
        address[] calldata members,
        uint128[] calldata shares,
        string calldata memo
    ) external returns (bytes32 id) {
        uint256 n = members.length;
        if (payee == address(0) || n == 0 || n > MAX_MEMBERS || n != shares.length) revert InvalidSplit();
        id = splitId(msg.sender, salt);
        if (_splits[id].organizer != address(0)) revert AlreadyExists();
        uint128 total;
        for (uint256 i; i < n; ++i) {
            address m = members[i];
            if (m == address(0) || m == payee || shares[i] == 0 || shareOf[id][m] != 0) revert InvalidSplit();
            shareOf[id][m] = shares[i];
            total += shares[i];
        }
        _splits[id] = Split({
            organizer: msg.sender,
            payee: payee,
            total: total,
            paidTotal: 0,
            memberCount: uint32(n),
            paidCount: 0
        });
        emit SplitCreated(id, msg.sender, payee, total, members, shares, memo);
    }

    /// @notice Pays the caller's share of split `id` to its payee. Needs an approval for the share.
    function payShare(bytes32 id) external {
        uint128 share = shareOf[id][msg.sender];
        if (share == 0) revert NotMember();
        if (hasPaid[id][msg.sender]) revert AlreadyPaid();
        hasPaid[id][msg.sender] = true;
        Split storage sp = _splits[id];
        sp.paidTotal += share;
        sp.paidCount += 1;
        token.safeTransferFrom(msg.sender, sp.payee, share);
        emit SharePaid(id, msg.sender, sp.payee, share);
    }

    function getSplit(bytes32 id) external view returns (Split memory) {
        return _splits[id];
    }

    // ---------------------------------------------------------------- shared pot

    function potId(address organizer, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode("ioniq.pot", organizer, salt));
    }

    function createPot(bytes32 salt, address beneficiary, uint128 goal, uint64 deadline, string calldata memo)
        external
        returns (bytes32 id)
    {
        if (beneficiary == address(0) || goal == 0 || deadline <= block.timestamp) revert InvalidPot();
        id = potId(msg.sender, salt);
        if (_pots[id].organizer != address(0)) revert AlreadyExists();
        _pots[id] = Pot({
            organizer: msg.sender,
            beneficiary: beneficiary,
            goal: goal,
            raised: 0,
            deadline: deadline,
            released: false
        });
        emit PotCreated(id, msg.sender, beneficiary, goal, deadline, memo);
    }

    /// @notice Puts `amount` into pot `id`. Needs an approval for the amount.
    function contribute(bytes32 id, uint128 amount) external {
        Pot storage pot = _pots[id];
        if (pot.organizer == address(0)) revert UnknownPot();
        if (pot.released || block.timestamp >= pot.deadline) revert PotClosed();
        if (amount == 0) revert InvalidPot();
        pot.raised += amount;
        contributed[id][msg.sender] += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Contributed(id, msg.sender, amount, pot.raised);
    }

    /// @notice Sends everything raised to the beneficiary once the goal is met. Anyone may call it.
    function release(bytes32 id) external {
        Pot storage pot = _pots[id];
        if (pot.organizer == address(0)) revert UnknownPot();
        if (pot.released) revert PotClosed();
        if (pot.raised < pot.goal) revert GoalNotReached();
        pot.released = true;
        token.safeTransfer(pot.beneficiary, pot.raised);
        emit PotReleased(id, pot.beneficiary, pot.raised);
    }

    /// @notice After the deadline, if the goal was missed, returns the caller's contribution.
    function refund(bytes32 id) external {
        Pot storage pot = _pots[id];
        if (pot.organizer == address(0)) revert UnknownPot();
        if (pot.released || block.timestamp < pot.deadline || pot.raised >= pot.goal) revert RefundNotAvailable();
        uint128 amount = contributed[id][msg.sender];
        if (amount == 0) revert NothingToRefund();
        contributed[id][msg.sender] = 0;
        pot.raised -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Refunded(id, msg.sender, amount);
    }

    function getPot(bytes32 id) external view returns (Pot memory) {
        return _pots[id];
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title IoniqInvoices
/// @notice Merchant invoices and payment requests ("pay me $12 for lunch"), paid in tUSD8.
///
///   - The id is derived from the merchant and a random salt, so nobody can claim an id first.
///   - An invoice is paid once, for exactly its amount, straight to the merchant. If `payer` is set,
///     only that account can pay it.
///   - Line items, titles and notes live in the `meta` JSON of the InvoiceCreated event: the PDF and
///     the pay page read them from the chain, so there is no database.
contract IoniqInvoices {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Open,
        Paid,
        Cancelled
    }

    struct Invoice {
        address merchant;
        address payer;
        address paidBy;
        uint128 amount;
        uint64 createdAt;
        uint64 dueAt;
        uint64 paidAt;
        Status status;
    }

    IERC20 public immutable token;
    mapping(bytes32 id => Invoice) internal _invoices;

    event InvoiceCreated(
        bytes32 indexed id, address indexed merchant, address indexed payer, uint128 amount, uint64 dueAt, string meta
    );
    event InvoicePaid(bytes32 indexed id, address indexed paidBy, address indexed merchant, uint128 amount);
    event InvoiceCancelled(bytes32 indexed id);

    error InvalidInvoice();
    error InvoiceExists();
    error NotOpen(Status status);
    error NotPayer();
    error NotMerchant();

    constructor(IERC20 token_) {
        token = token_;
    }

    function invoiceId(address merchant, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode("ioniq.invoice", merchant, salt));
    }

    /// @param payer Who may pay: an account, or address(0) for anyone with the link.
    /// @param dueAt Shown on the invoice; late payments are still accepted.
    function create(bytes32 salt, uint128 amount, uint64 dueAt, address payer, string calldata meta)
        external
        returns (bytes32 id)
    {
        if (amount == 0) revert InvalidInvoice();
        id = invoiceId(msg.sender, salt);
        if (_invoices[id].status != Status.None) revert InvoiceExists();
        _invoices[id] = Invoice({
            merchant: msg.sender,
            payer: payer,
            paidBy: address(0),
            amount: amount,
            createdAt: uint64(block.timestamp),
            dueAt: dueAt,
            paidAt: 0,
            status: Status.Open
        });
        emit InvoiceCreated(id, msg.sender, payer, amount, dueAt, meta);
    }

    /// @notice Pays invoice `id` in full. The caller must have approved this contract for the amount.
    function pay(bytes32 id) external {
        Invoice storage inv = _invoices[id];
        if (inv.status != Status.Open) revert NotOpen(inv.status);
        if (inv.payer != address(0) && inv.payer != msg.sender) revert NotPayer();
        inv.status = Status.Paid;
        inv.paidBy = msg.sender;
        inv.paidAt = uint64(block.timestamp);
        token.safeTransferFrom(msg.sender, inv.merchant, inv.amount);
        emit InvoicePaid(id, msg.sender, inv.merchant, inv.amount);
    }

    function cancel(bytes32 id) external {
        Invoice storage inv = _invoices[id];
        if (inv.merchant != msg.sender) revert NotMerchant();
        if (inv.status != Status.Open) revert NotOpen(inv.status);
        inv.status = Status.Cancelled;
        emit InvoiceCancelled(id);
    }

    function getInvoice(bytes32 id) external view returns (Invoice memory) {
        return _invoices[id];
    }
}

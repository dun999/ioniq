// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IoniqBase} from "./IoniqBase.sol";
import {IoniqAccount} from "../src/IoniqAccount.sol";
import {IoniqNames} from "../src/IoniqNames.sol";
import {IoniqInvoices} from "../src/IoniqInvoices.sol";
import {IoniqGroups} from "../src/IoniqGroups.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// @notice Names, invoices and groups, driven through real passkey-signed account calls.
contract IoniqAppsTest is IoniqBase {
    MockUSD8 internal usd;
    User internal rina;
    User internal ben;
    User internal ana;

    function setUp() public {
        vm.warp(1_765_000_000);
        usd = new MockUSD8();
        _deployIoniq(IERC20(address(usd)));
        rina = _newUser("rina");
        ben = _newUser("ben");
        ana = _newUser("ana");
        usd.mint(address(rina.acct), 100e6);
        usd.mint(address(ben.acct), 100e6);
        usd.mint(address(ana.acct), 100e6);
    }

    function _approveAnd(address spender, uint256 amount, address target, bytes memory data)
        internal
        view
        returns (IoniqAccount.Call[] memory)
    {
        return _two(address(usd), abi.encodeCall(IERC20.approve, (spender, amount)), target, data);
    }

    // ---------------------------------------------------------------- names

    function _register(User memory u, string memory name) internal {
        _execPasskey(u, _one(address(names), abi.encodeCall(IoniqNames.register, (name))));
    }

    function test_names_registerAndResolve() public {
        _register(rina, "rina");
        assertEq(names.resolve("rina"), address(rina.acct));
        assertEq(names.nameOf(address(rina.acct)), "rina");
    }

    function test_names_taken() public {
        _register(rina, "rina");
        _expectRevert(IoniqNames.NameTaken.selector);
        _register(ben, "rina");
    }

    function test_names_onePerAccount() public {
        _register(rina, "rina");
        _expectRevert(IoniqNames.AlreadyNamed.selector);
        _register(rina, "rina2");
    }

    function test_names_onlyAccounts() public {
        vm.expectRevert(IoniqNames.NotAnAccount.selector);
        names.register("squatter");
    }

    function test_names_validation() public view {
        assertTrue(names.isValid("rina_99"));
        assertFalse(names.isValid("ab"));
        assertFalse(names.isValid("Rina"));
        assertFalse(names.isValid("rina!"));
        assertFalse(names.isValid("abcdefghijklmnopqrstu"));
    }

    // ---------------------------------------------------------------- invoices

    function _createInvoice(User memory merchant, bytes32 salt, uint128 amount, address payer)
        internal
        returns (bytes32 id)
    {
        id = invoices.invoiceId(address(merchant.acct), salt);
        bytes memory data = abi.encodeCall(
            IoniqInvoices.create, (salt, amount, uint64(block.timestamp + 7 days), payer, '{"title":"Logo design"}')
        );
        _execPasskey(merchant, _one(address(invoices), data));
    }

    function _payInvoice(User memory payer, bytes32 id, uint256 amount) internal {
        _execPasskey(
            payer, _approveAnd(address(invoices), amount, address(invoices), abi.encodeCall(IoniqInvoices.pay, (id)))
        );
    }

    function test_invoice_createAndPay() public {
        bytes32 id = _createInvoice(rina, keccak256("a"), 40e6, address(0));
        IoniqInvoices.Invoice memory inv = invoices.getInvoice(id);
        assertEq(inv.merchant, address(rina.acct));
        assertEq(uint8(inv.status), uint8(IoniqInvoices.Status.Open));

        _payInvoice(ben, id, 40e6);
        inv = invoices.getInvoice(id);
        assertEq(uint8(inv.status), uint8(IoniqInvoices.Status.Paid));
        assertEq(inv.paidBy, address(ben.acct));
        assertEq(inv.paidAt, block.timestamp);
        assertEq(usd.balanceOf(address(rina.acct)), 140e6);
    }

    function test_invoice_cannotPayTwice() public {
        bytes32 id = _createInvoice(rina, keccak256("a"), 40e6, address(0));
        _payInvoice(ben, id, 40e6);
        _expectRevert(abi.encodeWithSelector(IoniqInvoices.NotOpen.selector, IoniqInvoices.Status.Paid));
        _payInvoice(ana, id, 40e6);
    }

    function test_invoice_cannotUnderpay() public {
        bytes32 id = _createInvoice(rina, keccak256("a"), 40e6, address(0));
        _expectRevert(); // allowance too low for the exact amount
        _payInvoice(ben, id, 1);
    }

    function test_invoice_payerRestricted() public {
        bytes32 id = _createInvoice(rina, keccak256("a"), 10e6, address(ben.acct));
        _expectRevert(IoniqInvoices.NotPayer.selector);
        _payInvoice(ana, id, 10e6);
        _payInvoice(ben, id, 10e6);
    }

    function test_invoice_cancel() public {
        bytes32 id = _createInvoice(rina, keccak256("a"), 10e6, address(0));
        vm.prank(address(ben.acct));
        vm.expectRevert(IoniqInvoices.NotMerchant.selector);
        invoices.cancel(id);
        vm.prank(address(rina.acct));
        invoices.cancel(id);
        _expectRevert(abi.encodeWithSelector(IoniqInvoices.NotOpen.selector, IoniqInvoices.Status.Cancelled));
        _payInvoice(ben, id, 10e6);
    }

    function test_invoice_idsAreScopedToMerchant() public {
        bytes32 salt = keccak256("same");
        bytes32 a = _createInvoice(rina, salt, 10e6, address(0));
        bytes32 b = _createInvoice(ben, salt, 10e6, address(0));
        assertTrue(a != b);
        _expectRevert(IoniqInvoices.InvoiceExists.selector);
        _createInvoice(rina, salt, 99e6, address(0));
    }

    // ---------------------------------------------------------------- split a bill

    function _createSplit(bytes32 salt) internal returns (bytes32 id) {
        address[] memory members = new address[](2);
        members[0] = address(ben.acct);
        members[1] = address(ana.acct);
        uint128[] memory shares = new uint128[](2);
        shares[0] = 15e6;
        shares[1] = 25e6;
        id = groups.splitId(address(rina.acct), salt);
        bytes memory data =
            abi.encodeCall(IoniqGroups.createSplit, (salt, address(rina.acct), members, shares, "Taxi + dinner"));
        _execPasskey(rina, _one(address(groups), data));
    }

    function _payShare(User memory u, bytes32 id, uint256 amount) internal {
        _execPasskey(u, _approveAnd(address(groups), amount, address(groups), abi.encodeCall(IoniqGroups.payShare, (id))));
    }

    function test_split_flow() public {
        bytes32 id = _createSplit(keccak256("s"));
        IoniqGroups.Split memory sp = groups.getSplit(id);
        assertEq(sp.total, 40e6);
        assertEq(sp.memberCount, 2);

        _payShare(ben, id, 15e6);
        _payShare(ana, id, 25e6);
        sp = groups.getSplit(id);
        assertEq(sp.paidCount, 2);
        assertEq(sp.paidTotal, 40e6);
        assertEq(usd.balanceOf(address(rina.acct)), 140e6);
        assertEq(usd.balanceOf(address(groups)), 0);
    }

    function test_split_rejectsDoublePayAndStrangers() public {
        bytes32 id = _createSplit(keccak256("s"));
        _payShare(ben, id, 15e6);
        _expectRevert(IoniqGroups.AlreadyPaid.selector);
        _payShare(ben, id, 15e6);
        User memory eve = _newUser("eve");
        usd.mint(address(eve.acct), 10e6);
        _expectRevert(IoniqGroups.NotMember.selector);
        _payShare(eve, id, 1e6);
    }

    function test_split_rejectsDuplicateMembersAndPayeeAsMember() public {
        address[] memory members = new address[](2);
        members[0] = address(ben.acct);
        members[1] = address(ben.acct);
        uint128[] memory shares = new uint128[](2);
        shares[0] = 1e6;
        shares[1] = 1e6;
        vm.expectRevert(IoniqGroups.InvalidSplit.selector);
        groups.createSplit(keccak256("d"), address(rina.acct), members, shares, "");
        members[1] = address(rina.acct);
        vm.expectRevert(IoniqGroups.InvalidSplit.selector);
        groups.createSplit(keccak256("d"), address(rina.acct), members, shares, "");
    }

    // ---------------------------------------------------------------- shared pot

    function _createPot(uint128 goal, uint64 ttl) internal returns (bytes32 id) {
        bytes32 salt = keccak256("pot");
        id = groups.potId(address(rina.acct), salt);
        bytes memory data = abi.encodeCall(
            IoniqGroups.createPot, (salt, address(rina.acct), goal, uint64(block.timestamp) + ttl, "Bali trip")
        );
        _execPasskey(rina, _one(address(groups), data));
    }

    function _contribute(User memory u, bytes32 id, uint128 amount) internal {
        _execPasskey(
            u, _approveAnd(address(groups), amount, address(groups), abi.encodeCall(IoniqGroups.contribute, (id, amount)))
        );
    }

    function test_pot_reachGoalAndRelease() public {
        bytes32 id = _createPot(50e6, 7 days);
        _contribute(ben, id, 30e6);
        vm.expectRevert(IoniqGroups.GoalNotReached.selector);
        groups.release(id);
        _contribute(ana, id, 20e6);
        groups.release(id); // anyone can trigger it
        assertEq(usd.balanceOf(address(rina.acct)), 150e6);
        assertTrue(groups.getPot(id).released);
        _expectRevert(IoniqGroups.PotClosed.selector);
        _contribute(ben, id, 1e6);
    }

    function test_pot_refundAfterMissedDeadline() public {
        bytes32 id = _createPot(50e6, 7 days);
        _contribute(ben, id, 30e6);
        vm.prank(address(ben.acct));
        vm.expectRevert(IoniqGroups.RefundNotAvailable.selector);
        groups.refund(id);

        vm.warp(block.timestamp + 7 days);
        _expectRevert(IoniqGroups.PotClosed.selector);
        _contribute(ana, id, 20e6);
        vm.prank(address(ben.acct));
        groups.refund(id);
        assertEq(usd.balanceOf(address(ben.acct)), 100e6);
        vm.prank(address(ben.acct));
        vm.expectRevert(IoniqGroups.NothingToRefund.selector);
        groups.refund(id);
    }

    function test_pot_noRefundOnceGoalMet() public {
        bytes32 id = _createPot(10e6, 1 days);
        _contribute(ben, id, 10e6);
        vm.warp(block.timestamp + 2 days);
        vm.prank(address(ben.acct));
        vm.expectRevert(IoniqGroups.RefundNotAvailable.selector);
        groups.refund(id);
        groups.release(id);
    }
}

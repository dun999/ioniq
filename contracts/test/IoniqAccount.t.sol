// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {IoniqBase} from "./IoniqBase.sol";
import {IoniqAccount} from "../src/IoniqAccount.sol";
import {IoniqInvoices} from "../src/IoniqInvoices.sol";
import {WebAuthnLib} from "../src/lib/WebAuthnLib.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

contract IoniqAccountTest is IoniqBase {
    MockUSD8 internal usd;
    User internal rina;
    User internal ben;

    function setUp() public {
        vm.warp(1_765_000_000);
        usd = new MockUSD8();
        _deployIoniq(IERC20(address(usd)));
        rina = _newUser("rina");
        ben = _newUser("ben");
        usd.mint(address(rina.acct), 100e6);
    }

    // ---------------------------------------------------------------- factory

    function test_factory_deterministicAndIdempotent() public {
        assertEq(factory.getAddress(rina.qx, rina.qy), address(rina.acct));
        assertTrue(factory.isAccount(address(rina.acct)));
        assertEq(factory.createAccount(rina.qx, rina.qy), address(rina.acct));
        assertEq(rina.acct.ownerX(), rina.qx);
        assertEq(rina.acct.ownerY(), rina.qy);
    }

    function test_factory_rejectsInvalidKey() public {
        vm.expectRevert(IoniqAccount.InvalidKey.selector);
        factory.createAccount(bytes32(uint256(1)), bytes32(uint256(2)));
    }

    function test_initialize_onlyOnce() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        rina.acct.initialize(ben.qx, ben.qy);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        implementation.initialize(ben.qx, ben.qy);
    }

    // ---------------------------------------------------------------- passkey

    function test_passkey_payWithMemo() public {
        vm.expectEmit(address(rina.acct));
        emit IoniqAccount.PaymentSent(address(ben.acct), 12e6, "dinner");
        _execPasskey(rina, _payCall(rina, address(ben.acct), 12e6, "dinner"));
        assertEq(usd.balanceOf(address(ben.acct)), 12e6);
        assertEq(usd.balanceOf(address(rina.acct)), 88e6);
        assertEq(rina.acct.nonce(), 1);
    }

    function test_passkey_gas() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "coffee");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _passkeySign(rina, calls, deadline);
        uint256 g = gasleft();
        rina.acct.executeWithPasskey(calls, deadline, a);
        emit log_named_uint("passkey payment gas", g - gasleft());
    }

    function test_passkey_rejectsReplay() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _passkeySign(rina, calls, deadline);
        rina.acct.executeWithPasskey(calls, deadline, a);
        vm.expectRevert(IoniqAccount.BadSignature.selector);
        rina.acct.executeWithPasskey(calls, deadline, a);
    }

    function test_passkey_rejectsOtherKey() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _signChallenge(ben.pk, rina.acct.passkeyChallenge(calls, deadline), 0x05);
        vm.expectRevert(IoniqAccount.BadSignature.selector);
        rina.acct.executeWithPasskey(calls, deadline, a);
    }

    function test_passkey_rejectsTamperedCalls() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _passkeySign(rina, calls, deadline);
        IoniqAccount.Call[] memory evil = _payCall(rina, address(0xBAD), 99e6, "");
        vm.expectRevert(IoniqAccount.BadSignature.selector);
        rina.acct.executeWithPasskey(evil, deadline, a);
    }

    function test_passkey_rejectsWithoutUserVerification() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _signChallenge(rina.pk, rina.acct.passkeyChallenge(calls, deadline), 0x01);
        vm.expectRevert(IoniqAccount.BadSignature.selector);
        rina.acct.executeWithPasskey(calls, deadline, a);
    }

    function test_passkey_rejectsHighS() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _passkeySign(rina, calls, deadline);
        a.s = bytes32(P256_N - uint256(a.s));
        vm.expectRevert(IoniqAccount.BadSignature.selector);
        rina.acct.executeWithPasskey(calls, deadline, a);
    }

    function test_passkey_rejectsExpired() public {
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        WebAuthnLib.Assertion memory a = _passkeySign(rina, calls, deadline);
        vm.warp(deadline + 1);
        vm.expectRevert(IoniqAccount.Expired.selector);
        rina.acct.executeWithPasskey(calls, deadline, a);
    }

    function test_passkey_bubblesInnerRevert() public {
        _expectRevert(); // ERC20InsufficientBalance from the token
        _execPasskey(rina, _payCall(rina, address(ben.acct), 1_000e6, ""));
        assertEq(rina.acct.nonce(), 0, "whole batch reverted");
    }

    function test_selfOnly_functionsRejectOutsiders() public {
        vm.expectRevert(IoniqAccount.OnlySelf.selector);
        rina.acct.transferWithMemo(address(this), 1e6, "steal");
        vm.expectRevert(IoniqAccount.OnlySelf.selector);
        rina.acct.grantSession(ben.qx, ben.qy, 1e6, 1e6, uint64(block.timestamp + 1 days));
        vm.expectRevert(IoniqAccount.OnlySelf.selector);
        rina.acct.revokeAllSessions();
        vm.expectRevert(IoniqAccount.OnlySelf.selector);
        rina.acct.addSchedule(address(this), 1e6, 1 days, 0, 1, "");
    }

    // ---------------------------------------------------------------- sessions (AI assistant)

    function _grant(SessionKey memory k, uint128 perTx, uint128 daily, uint64 ttl) internal {
        _execPasskey(rina, _grantCall(rina, k, perTx, daily, uint64(block.timestamp) + ttl));
    }

    function test_session_payWithinCaps() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 20e6, "dinner"));
        assertEq(usd.balanceOf(address(ben.acct)), 20e6);
        (bool active,, uint256 remaining, uint64 exp) = rina.acct.sessionStatus(k.id);
        assertTrue(active);
        assertEq(remaining, 30e6);
        assertEq(exp, block.timestamp + 1 days);
    }

    function test_session_gas() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        IoniqAccount.Call[] memory calls = _payCall(rina, address(ben.acct), 1e6, "coffee");
        uint256 deadline = block.timestamp + 60;
        (bytes32 r, bytes32 s) = _sessionSign(rina.acct, k, calls, deadline);
        uint256 g = gasleft();
        rina.acct.executeWithSession(k.id, calls, deadline, r, s);
        emit log_named_uint("session payment gas", g - gasleft());
    }

    function test_session_plainTokenTransferCounts() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        _execSession(rina, k, _one(address(usd), abi.encodeCall(IERC20.transfer, (address(ben.acct), 5e6))));
        (,, uint256 remaining,) = rina.acct.sessionStatus(k.id);
        assertEq(remaining, 45e6);
    }

    function test_session_overPerPaymentCap() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        _expectRevert(abi.encodeWithSelector(IoniqAccount.OverPerPaymentLimit.selector, 21e6, 20e6));
        _execSession(rina, k, _payCall(rina, address(ben.acct), 21e6, ""));
    }

    function test_session_perPaymentCapCountsWholeBatch() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        bytes memory pay = abi.encodeCall(IoniqAccount.transferWithMemo, (address(ben.acct), 15e6, ""));
        IoniqAccount.Call[] memory calls = _two(address(rina.acct), pay, address(rina.acct), pay);
        _expectRevert(abi.encodeWithSelector(IoniqAccount.OverPerPaymentLimit.selector, 30e6, 20e6));
        _execSession(rina, k, calls);
    }

    function test_session_dailyCapAndReset() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 30e6, 3 days);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 20e6, ""));
        _expectRevert(abi.encodeWithSelector(IoniqAccount.OverDailyLimit.selector, 40e6, 30e6));
        _execSession(rina, k, _payCall(rina, address(ben.acct), 20e6, ""));
        vm.warp(block.timestamp + 1 days);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 20e6, ""));
        assertEq(usd.balanceOf(address(ben.acct)), 40e6);
    }

    function test_session_expires() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 hours);
        vm.warp(block.timestamp + 1 hours);
        _expectRevert(IoniqAccount.SessionInactive.selector);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 1e6, ""));
    }

    function test_session_revokeOne() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        _execPasskey(rina, _one(address(rina.acct), abi.encodeCall(IoniqAccount.revokeSession, (k.id))));
        _expectRevert(IoniqAccount.SessionInactive.selector);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 1e6, ""));
    }

    function test_session_revokeAll_thenRegrant() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        SessionKey memory k2 = _newSessionKey(rina.acct, "assistant-2");
        _grant(k, 20e6, 50e6, 1 days);
        _grant(k2, 20e6, 50e6, 1 days);
        _execPasskey(rina, _one(address(rina.acct), abi.encodeCall(IoniqAccount.revokeAllSessions, ())));
        _expectRevert(IoniqAccount.SessionInactive.selector);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 1e6, ""));
        _expectRevert(IoniqAccount.SessionInactive.selector);
        _execSession(rina, k2, _payCall(rina, address(ben.acct), 1e6, ""));
        _grant(k, 20e6, 50e6, 1 days);
        _execSession(rina, k, _payCall(rina, address(ben.acct), 1e6, ""));
    }

    function test_session_cannotGrantItselfMorePower() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        IoniqAccount.Call[] memory calls =
            _grantCall(rina, k, type(uint128).max, type(uint128).max, uint64(block.timestamp + 29 days));
        _expectRevert(abi.encodeWithSelector(IoniqAccount.CallNotAllowed.selector, 0));
        _execSession(rina, k, calls);
    }

    function test_session_cannotApproveStrangers() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        _expectRevert(abi.encodeWithSelector(IoniqAccount.CallNotAllowed.selector, 0));
        _execSession(rina, k, _one(address(usd), abi.encodeCall(IERC20.approve, (address(0xBAD), 1e6))));
    }

    function test_session_cannotCallOtherContracts() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        _expectRevert(abi.encodeWithSelector(IoniqAccount.CallNotAllowed.selector, 0));
        _execSession(rina, k, _one(address(names), abi.encodeWithSignature("register(string)", "hijack")));
    }

    function test_session_cannotUseTransferFrom() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        bytes memory data = abi.encodeCall(IERC20.transferFrom, (address(rina.acct), address(0xBAD), 1e6));
        _expectRevert(abi.encodeWithSelector(IoniqAccount.CallNotAllowed.selector, 0));
        _execSession(rina, k, _one(address(usd), data));
    }

    function test_session_rejectsWrongKeySignature() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        SessionKey memory attacker = _newSessionKey(rina.acct, "attacker");
        _grant(k, 20e6, 50e6, 1 days);
        IoniqAccount.Call[] memory calls = _payCall(rina, address(0xBAD), 1e6, "");
        uint256 deadline = block.timestamp + 60;
        bytes32 h = sha256(abi.encodePacked(rina.acct.sessionDigest(k.id, calls, deadline)));
        (bytes32 r, bytes32 s) = vm.signP256(attacker.pk, h);
        vm.expectRevert(IoniqAccount.BadSignature.selector);
        rina.acct.executeWithSession(k.id, calls, deadline, r, _lowS(s));
    }

    function test_session_maxDuration() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        IoniqAccount.Call[] memory calls = _grantCall(rina, k, 1e6, 1e6, uint64(block.timestamp + 31 days));
        _expectRevert(IoniqAccount.SessionTooLong.selector);
        _execPasskey(rina, calls);
    }

    function test_session_paysInvoice_andLeavesNoAllowance() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 20e6, 50e6, 1 days);
        bytes32 salt = keccak256("inv-1");
        vm.prank(address(ben.acct));
        bytes32 id = invoices.create(salt, 15e6, 0, address(0), '{"title":"Lunch"}');

        IoniqAccount.Call[] memory calls = _two(
            address(usd),
            abi.encodeCall(IERC20.approve, (address(invoices), 15e6)),
            address(invoices),
            abi.encodeCall(IoniqInvoices.pay, (id))
        );
        _execSession(rina, k, calls);
        assertEq(usd.balanceOf(address(ben.acct)), 15e6);
        assertEq(usd.allowance(address(rina.acct), address(invoices)), 0);
        (,, uint256 remaining,) = rina.acct.sessionStatus(k.id);
        assertEq(remaining, 35e6);
    }

    function test_session_cannotSpendLeftoverAllowance() public {
        // Owner leaves an allowance behind (not something the app does, but the session must not use it).
        _execPasskey(rina, _one(address(usd), abi.encodeCall(IERC20.approve, (address(invoices), 50e6))));
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _grant(k, 1e6, 1e6, 1 days);
        vm.prank(address(ben.acct));
        bytes32 id = invoices.create(keccak256("big"), 50e6, 0, address(0), "{}");
        _expectRevert(); // allowance was cleared before the batch ran
        _execSession(rina, k, _one(address(invoices), abi.encodeCall(IoniqInvoices.pay, (id))));
    }

    // ---------------------------------------------------------------- schedules

    function _addSchedule(uint128 amount, uint64 interval, uint32 runs) internal returns (uint256 id) {
        _execPasskey(
            rina,
            _one(
                address(rina.acct),
                abi.encodeCall(IoniqAccount.addSchedule, (address(ben.acct), amount, interval, 0, runs, "allowance"))
            )
        );
        id = rina.acct.scheduleCount() - 1;
    }

    function test_schedule_runsWhenDue() public {
        uint256 id = _addSchedule(5e6, 1 days, 2);
        rina.acct.runSchedule(id);
        assertEq(usd.balanceOf(address(ben.acct)), 5e6);
        vm.expectRevert(abi.encodeWithSelector(IoniqAccount.ScheduleNotDue.selector, uint64(block.timestamp + 1 days)));
        rina.acct.runSchedule(id);
        vm.warp(block.timestamp + 1 days);
        rina.acct.runSchedule(id);
        assertEq(usd.balanceOf(address(ben.acct)), 10e6);
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert(IoniqAccount.ScheduleInactive.selector);
        rina.acct.runSchedule(id);
    }

    function test_schedule_skipsMissedRuns() public {
        uint256 id = _addSchedule(5e6, 1 days, 10);
        vm.warp(block.timestamp + 5 days);
        rina.acct.runSchedule(id);
        vm.expectRevert();
        rina.acct.runSchedule(id);
        assertEq(usd.balanceOf(address(ben.acct)), 5e6);
        assertEq(rina.acct.getSchedule(id).nextRun, block.timestamp + 1 days);
    }

    function test_schedule_cancel() public {
        uint256 id = _addSchedule(5e6, 1 days, 3);
        _execPasskey(rina, _one(address(rina.acct), abi.encodeCall(IoniqAccount.cancelSchedule, (id))));
        vm.expectRevert(IoniqAccount.ScheduleInactive.selector);
        rina.acct.runSchedule(id);
    }

    function test_schedule_rejectsTinyInterval() public {
        IoniqAccount.Call[] memory calls = _one(
            address(rina.acct), abi.encodeCall(IoniqAccount.addSchedule, (address(ben.acct), 1e6, 59, 0, 1, ""))
        );
        _expectRevert(IoniqAccount.InvalidSchedule.selector);
        _execPasskey(rina, calls);
    }

    function test_schedule_unknown() public {
        vm.expectRevert(IoniqAccount.UnknownSchedule.selector);
        rina.acct.runSchedule(7);
    }
}

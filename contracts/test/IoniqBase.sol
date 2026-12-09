// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IoniqAccount} from "../src/IoniqAccount.sol";
import {IoniqFactory} from "../src/IoniqFactory.sol";
import {IoniqNames, IAccountRegistry} from "../src/IoniqNames.sol";
import {IoniqInvoices} from "../src/IoniqInvoices.sol";
import {IoniqGroups} from "../src/IoniqGroups.sol";
import {WebAuthnLib} from "../src/lib/WebAuthnLib.sol";

/// @notice Shared setup: deploys the ioniq contracts against `token` and signs like a browser would.
abstract contract IoniqBase is Test {
    uint256 internal constant P256_N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551;
    string internal constant CLIENT_DATA_SUFFIX = ',"origin":"http://localhost:3000","crossOrigin":false}';

    IERC20 internal token;
    IoniqInvoices internal invoices;
    IoniqGroups internal groups;
    IoniqAccount internal implementation;
    IoniqFactory internal factory;
    IoniqNames internal names;

    struct User {
        uint256 pk;
        bytes32 qx;
        bytes32 qy;
        IoniqAccount acct;
    }

    struct SessionKey {
        uint256 pk;
        bytes32 qx;
        bytes32 qy;
        bytes32 id;
    }

    // vm.expectRevert applies to the next external call, but the helpers below first make view calls
    // (challenge, digest, ids) to sign. Tests call _expectRevert instead; the helpers arm it right
    // before the account call.
    bool private _revertPending;
    bool private _revertAny;
    bytes private _revertData;

    function _expectRevert() internal {
        _revertPending = true;
        _revertAny = true;
    }

    function _expectRevert(bytes4 selector) internal {
        _expectRevert(abi.encodeWithSelector(selector));
    }

    function _expectRevert(bytes memory data) internal {
        _revertPending = true;
        _revertAny = false;
        _revertData = data;
    }

    function _armRevert() private {
        if (!_revertPending) return;
        _revertPending = false;
        if (_revertAny) vm.expectRevert();
        else vm.expectRevert(_revertData);
    }

    function _deployIoniq(IERC20 token_) internal {
        token = token_;
        invoices = new IoniqInvoices(token);
        groups = new IoniqGroups(token);
        implementation = new IoniqAccount(token, address(invoices), address(groups));
        factory = new IoniqFactory(address(implementation));
        names = new IoniqNames(IAccountRegistry(address(factory)));
    }

    function _p256Key(string memory label) internal pure returns (uint256) {
        return (uint256(keccak256(bytes(label))) % (P256_N - 1)) + 1;
    }

    function _newUser(string memory label) internal returns (User memory u) {
        u.pk = _p256Key(label);
        (uint256 x, uint256 y) = vm.publicKeyP256(u.pk);
        u.qx = bytes32(x);
        u.qy = bytes32(y);
        u.acct = IoniqAccount(factory.createAccount(u.qx, u.qy));
        vm.label(address(u.acct), label);
    }

    function _newSessionKey(IoniqAccount acct, string memory label) internal view returns (SessionKey memory k) {
        k.pk = _p256Key(label);
        (uint256 x, uint256 y) = vm.publicKeyP256(k.pk);
        k.qx = bytes32(x);
        k.qy = bytes32(y);
        k.id = acct.sessionKeyId(k.qx, k.qy);
    }

    function _lowS(bytes32 s) internal pure returns (bytes32) {
        return uint256(s) > P256_N / 2 ? bytes32(P256_N - uint256(s)) : s;
    }

    // ---------------------------------------------------------------- passkey signing (WebAuthn)

    function _authData(bytes1 flags) internal pure returns (bytes memory) {
        return abi.encodePacked(sha256("localhost"), flags, uint32(1));
    }

    function _signChallenge(uint256 pk, bytes32 challenge, bytes1 flags)
        internal
        pure
        returns (WebAuthnLib.Assertion memory a)
    {
        bytes memory authData = _authData(flags);
        bytes memory cdj = WebAuthnLib.clientDataJSON(challenge, CLIENT_DATA_SUFFIX);
        bytes32 h = sha256(abi.encodePacked(authData, sha256(cdj)));
        (bytes32 r, bytes32 s) = vm.signP256(pk, h);
        a = WebAuthnLib.Assertion({authenticatorData: authData, clientDataSuffix: CLIENT_DATA_SUFFIX, r: r, s: _lowS(s)});
    }

    function _passkeySign(User memory u, IoniqAccount.Call[] memory calls, uint256 deadline)
        internal
        view
        returns (WebAuthnLib.Assertion memory)
    {
        return _signChallenge(u.pk, u.acct.passkeyChallenge(calls, deadline), 0x05);
    }

    function _execPasskey(User memory u, IoniqAccount.Call[] memory calls) internal {
        uint256 deadline = block.timestamp + 5 minutes;
        WebAuthnLib.Assertion memory a = _passkeySign(u, calls, deadline);
        _armRevert();
        u.acct.executeWithPasskey(calls, deadline, a);
    }

    // ---------------------------------------------------------------- session signing (WebCrypto ECDSA)

    function _sessionSign(IoniqAccount acct, SessionKey memory k, IoniqAccount.Call[] memory calls, uint256 deadline)
        internal
        view
        returns (bytes32 r, bytes32 s)
    {
        bytes32 h = sha256(abi.encodePacked(acct.sessionDigest(k.id, calls, deadline)));
        (r, s) = vm.signP256(k.pk, h);
        s = _lowS(s);
    }

    function _execSession(User memory u, SessionKey memory k, IoniqAccount.Call[] memory calls) internal {
        uint256 deadline = block.timestamp + 5 minutes;
        (bytes32 r, bytes32 s) = _sessionSign(u.acct, k, calls, deadline);
        _armRevert();
        u.acct.executeWithSession(k.id, calls, deadline, r, s);
    }

    // ---------------------------------------------------------------- call builders

    function _one(address target, bytes memory data) internal pure returns (IoniqAccount.Call[] memory calls) {
        calls = new IoniqAccount.Call[](1);
        calls[0] = IoniqAccount.Call(target, 0, data);
    }

    function _two(address t0, bytes memory d0, address t1, bytes memory d1)
        internal
        pure
        returns (IoniqAccount.Call[] memory calls)
    {
        calls = new IoniqAccount.Call[](2);
        calls[0] = IoniqAccount.Call(t0, 0, d0);
        calls[1] = IoniqAccount.Call(t1, 0, d1);
    }

    function _payCall(User memory from, address to, uint256 amount, string memory memo)
        internal
        pure
        returns (IoniqAccount.Call[] memory)
    {
        return _one(address(from.acct), abi.encodeCall(IoniqAccount.transferWithMemo, (to, amount, memo)));
    }

    function _grantCall(User memory u, SessionKey memory k, uint128 perTx, uint128 daily, uint64 expiresAt)
        internal
        pure
        returns (IoniqAccount.Call[] memory)
    {
        return _one(address(u.acct), abi.encodeCall(IoniqAccount.grantSession, (k.qx, k.qy, perTx, daily, expiresAt)));
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IoniqAccount} from "./IoniqAccount.sol";

/// @title IoniqFactory
/// @notice Creates one IoniqAccount per passkey, at an address derived from the passkey's public key.
/// @dev No credential registry: a returning user on a new device signs any challenge with their passkey,
///      the app recovers the two candidate public keys from the signature, and `getAddress` tells which
///      one has an account. Nothing here can be squatted, because the address depends only on the key.
contract IoniqFactory {
    address public immutable implementation;
    mapping(address account => bool) public isAccount;

    event AccountCreated(address indexed account, bytes32 qx, bytes32 qy);

    constructor(address implementation_) {
        implementation = implementation_;
    }

    function getAddress(bytes32 qx, bytes32 qy) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation, _salt(qx, qy));
    }

    /// @notice Creates the account for passkey (qx, qy), or returns it if it already exists.
    function createAccount(bytes32 qx, bytes32 qy) external returns (address account) {
        account = getAddress(qx, qy);
        if (isAccount[account]) return account;
        Clones.cloneDeterministic(implementation, _salt(qx, qy));
        IoniqAccount(account).initialize(qx, qy);
        isAccount[account] = true;
        emit AccountCreated(account, qx, qy);
    }

    function _salt(bytes32 qx, bytes32 qy) private pure returns (bytes32) {
        return keccak256(abi.encode(qx, qy));
    }
}

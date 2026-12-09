// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IAccountRegistry {
    function isAccount(address account) external view returns (bool);
}

/// @title IoniqNames
/// @notice @usernames for ioniq accounts, so people pay "@rina" instead of a 0x address.
///         Only ioniq accounts can claim a name (one each), and a name can't be taken twice.
contract IoniqNames {
    uint256 public constant MIN_LENGTH = 3;
    uint256 public constant MAX_LENGTH = 20;

    IAccountRegistry public immutable factory;
    mapping(bytes32 nameHash => address account) public accountOfHash;
    mapping(address account => string name) public nameOf;

    event NameRegistered(address indexed account, string name);

    error NotAnAccount();
    error InvalidName();
    error NameTaken();
    error AlreadyNamed();

    constructor(IAccountRegistry factory_) {
        factory = factory_;
    }

    /// @notice Claims `name` for the calling account. Names are 3-20 characters of a-z, 0-9 and _.
    function register(string calldata name) external {
        if (!factory.isAccount(msg.sender)) revert NotAnAccount();
        if (!isValid(name)) revert InvalidName();
        bytes32 h = keccak256(bytes(name));
        if (accountOfHash[h] != address(0)) revert NameTaken();
        if (bytes(nameOf[msg.sender]).length != 0) revert AlreadyNamed();
        accountOfHash[h] = msg.sender;
        nameOf[msg.sender] = name;
        emit NameRegistered(msg.sender, name);
    }

    function resolve(string calldata name) external view returns (address) {
        return accountOfHash[keccak256(bytes(name))];
    }

    function isValid(string calldata name) public pure returns (bool) {
        bytes calldata b = bytes(name);
        if (b.length < MIN_LENGTH || b.length > MAX_LENGTH) return false;
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            bool ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "_";
            if (!ok) return false;
        }
        return true;
    }
}

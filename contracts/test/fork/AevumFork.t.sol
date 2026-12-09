// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IoniqBase} from "../IoniqBase.sol";
import {IoniqAccount} from "../../src/IoniqAccount.sol";
import {IoniqInvoices} from "../../src/IoniqInvoices.sol";
import {IoniqNames} from "../../src/IoniqNames.sol";

/// @notice Runs ioniq against the REAL tUSD8 on a local fork of Aevum testnet. No funds needed:
///         `deal` writes a balance into the fork only. Run with: make test-fork
contract AevumForkTest is IoniqBase {
    IERC20 constant TUSD8 = IERC20(0x456569838f1d43009A91ebA4263147Afd7233483);

    User internal rina;
    User internal ben;

    function setUp() public {
        assertEq(block.chainid, 44005, "run with --fork-url aevum");
        _deployIoniq(TUSD8);
        rina = _newUser("rina");
        ben = _newUser("ben");
        deal(address(TUSD8), address(rina.acct), 20e6);
    }

    function test_fork_onboardAndPayByName() public {
        _execPasskey(ben, _one(address(names), abi.encodeCall(IoniqNames.register, ("ben"))));
        address to = names.resolve("ben");
        _execPasskey(rina, _payCall(rina, to, 3e6, "coffee"));
        assertEq(TUSD8.balanceOf(address(ben.acct)), 3e6);
    }

    function test_fork_assistantPaysInvoiceWithinCaps() public {
        SessionKey memory k = _newSessionKey(rina.acct, "assistant");
        _execPasskey(rina, _grantCall(rina, k, 5e6, 10e6, uint64(block.timestamp + 1 days)));

        vm.prank(address(ben.acct));
        bytes32 id = invoices.create(keccak256("fork"), 4e6, 0, address(0), '{"title":"Fork test"}');
        _execSession(
            rina,
            k,
            _two(
                address(TUSD8),
                abi.encodeCall(IERC20.approve, (address(invoices), 4e6)),
                address(invoices),
                abi.encodeCall(IoniqInvoices.pay, (id))
            )
        );
        assertEq(TUSD8.balanceOf(address(ben.acct)), 4e6);
        assertEq(TUSD8.allowance(address(rina.acct), address(invoices)), 0);
    }
}

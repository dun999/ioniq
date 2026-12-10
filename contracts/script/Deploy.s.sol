// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Adapted from the Aevum Starter Kit's Deploy.s.sol (MIT, (c) 2026 PQA Labs).

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IoniqAccount} from "../src/IoniqAccount.sol";
import {IoniqFactory} from "../src/IoniqFactory.sol";
import {IoniqNames, IAccountRegistry} from "../src/IoniqNames.sol";
import {IoniqInvoices} from "../src/IoniqInvoices.sol";
import {IoniqGroups} from "../src/IoniqGroups.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// @notice Deploys the ioniq contracts.
///   - Aevum testnet and `make fork`: uses the real tUSD8.
///   - `make anvil` (chain 31337) only: deploys MockUSD8 first and mints 1,000 to the deployer.
///   - Anywhere else it stops, rather than deploy a token anyone can mint.
///   Writes the addresses to deployments/<chainId>.json for the web app.
contract Deploy is Script {
    address constant AEVUM_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    uint256 constant ANVIL_CHAIN = 31337;

    struct Deployment {
        address token;
        address invoices;
        address groups;
        address implementation;
        address factory;
        address names;
        uint256 deployBlock;
    }

    function run() external returns (Deployment memory d) {
        d.deployBlock = block.number;
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();

        // DEPLOY_MOCK_TOKEN=true: use a fresh, freely mintable MockUSD8 even where tUSD8 exists (testnet demos).
        bool mockToken = vm.envOr("DEPLOY_MOCK_TOKEN", false);
        if (AEVUM_TUSD8.code.length > 0 && !mockToken) {
            d.token = AEVUM_TUSD8;
        } else {
            require(mockToken || block.chainid == ANVIL_CHAIN, "tUSD8 not found on this chain. Check the RPC (Aevum testnet is 44005).");
            MockUSD8 mock = new MockUSD8();
            mock.mint(deployer, 1_000e6);
            d.token = address(mock);
        }

        IERC20 token = IERC20(d.token);
        d.invoices = address(new IoniqInvoices(token));
        d.groups = address(new IoniqGroups(token));
        d.implementation = address(new IoniqAccount(token, d.invoices, d.groups));
        d.factory = address(new IoniqFactory(d.implementation));
        d.names = address(new IoniqNames(IAccountRegistry(d.factory)));
        vm.stopBroadcast();

        console.log("chainId        ", block.chainid);
        console.log("deployBlock    ", d.deployBlock);
        console.log("token (tUSD8)  ", d.token);
        console.log("IoniqInvoices  ", d.invoices);
        console.log("IoniqGroups    ", d.groups);
        console.log("IoniqAccount   ", d.implementation);
        console.log("IoniqFactory   ", d.factory);
        console.log("IoniqNames     ", d.names);

        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "deployBlock", d.deployBlock);
        vm.serializeAddress(k, "token", d.token);
        vm.serializeAddress(k, "invoices", d.invoices);
        vm.serializeAddress(k, "groups", d.groups);
        vm.serializeAddress(k, "accountImplementation", d.implementation);
        vm.serializeAddress(k, "factory", d.factory);
        string memory json = vm.serializeAddress(k, "names", d.names);
        vm.writeJson(json, string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json"));
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

/// @title WebAuthnLib
/// @notice Verifies a passkey (WebAuthn) assertion over a 32-byte challenge on a Shanghai EVM.
/// @dev OpenZeppelin's WebAuthn library (5.4+) slices bytes with MCOPY, a Cancun opcode that Aevum
///      does not have. Instead of parsing clientDataJSON we rebuild it. Browsers serialize it as
///          {"type":"webauthn.get","challenge":"<base64url(challenge)>",...rest}
///      (WebAuthn Level 2, section 5.8.1.1), so the caller only sends `clientDataSuffix`: everything
///      after the challenge's closing quote, for example `,"origin":"https://ioniq.app","crossOrigin":false}`.
///      If a browser ever serialized differently the signature would simply not verify; funds are never
///      at risk, because the challenge and type are always the ones this contract wrote.
library WebAuthnLib {
    struct Assertion {
        bytes authenticatorData;
        string clientDataSuffix;
        bytes32 r;
        bytes32 s;
    }

    bytes1 private constant FLAG_USER_PRESENT = 0x01;
    bytes1 private constant FLAG_USER_VERIFIED = 0x04;

    /// @notice The clientDataJSON a browser produces for `challenge`, given the part after the challenge.
    function clientDataJSON(bytes32 challenge, string memory suffix) internal pure returns (bytes memory) {
        return abi.encodePacked(
            '{"type":"webauthn.get","challenge":"', Base64.encodeURL(abi.encodePacked(challenge)), '"', suffix
        );
    }

    /// @notice True if `a` is a user-verified assertion over `challenge` by the P-256 key (qx, qy).
    /// @dev `a.s` must be in the lower half of the curve order (P256.verify rejects malleable signatures);
    ///      clients normalize s -> n - s before submitting.
    function verify(bytes32 challenge, Assertion memory a, bytes32 qx, bytes32 qy) internal view returns (bool) {
        if (a.authenticatorData.length < 37) return false;
        bytes1 flags = a.authenticatorData[32];
        if (flags & FLAG_USER_PRESENT == 0 || flags & FLAG_USER_VERIFIED == 0) return false;
        bytes32 digest =
            sha256(abi.encodePacked(a.authenticatorData, sha256(clientDataJSON(challenge, a.clientDataSuffix))));
        return P256.verify(digest, a.r, a.s, qx, qy);
    }
}

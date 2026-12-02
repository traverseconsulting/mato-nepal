# MATŌ
### The Open Marketplace

[Explore The Closet](https://traverseconsulting.github.io/mato-nepal/) · [Source code](./index.html)

MATŌ is an experimental peer-to-peer marketplace designed around Bitcoin SV (BSV), public listing data and independently controlled cryptographic identities. Its interface combines a restrained ivory, charcoal and gold palette with a compact publishing workflow. Prices are displayed using the Bitcoin symbol **₿**; all amounts refer to BSV.

> **Development status:** Browser-based prototype. The current implementation prepares listing data, estimates publication fees, generates keys and payment requests, and creates encrypted receipts. It does not sign or broadcast publication transactions, verify payments, or synchronize listings across users. Do not send real funds to prototype addresses.

## 1. Marketplace experience

- **The Closet:** Browse locally available listings in a responsive photographic grid.
- **Sell an item:** Enter 1–10 photographs (up to 8 MiB each), an item name (100 characters), description (1,200 characters), and price (up to eight decimal places).
- **Live publication metadata:** Each field displays its byte count, estimated miner fee, zero-satoshi data output and script hash alongside the input.
- **Publish:** Prepare a pending listing, encrypted receipt and funding QR code.
- **Purchase:** Open an existing listing and request a payment QR after entering buyer name and shipping address. The current code does not transmit or persist these shipping details.

## 2. Architecture

```mermaid
flowchart TD
    A[Seller enters listing] --> B[Rotate owner key in browser]
    A --> C[Build keyed OP_RETURN scripts]
    C --> D[Estimate fees and hash scripts]
    B --> E[Publish]
    D --> E
    E --> F[Generate independent item HD seed]
    F --> G[Encrypt seed to owner public key]
    G --> H[Store pending listing in IndexedDB]
    F --> I[Generate item-address funding QR]
    H -. Future payment verification .-> J[Sign and broadcast field transactions]
    J -. Future indexing .-> K[Public marketplace]
```

Solid arrows represent current prototype behavior; dashed arrows represent planned integration.

## 3. Publication protocol

Each populated field is modeled as a separate transaction containing a zero-satoshi data output. The script uses two data pushes:

```text
OP_FALSE OP_RETURN <KEY> <VALUE>
```

| Key | Value encoding | Output value |
| --- | --- | ---: |
| ITEMNAME | UTF-8 item name | 0 sats |
| DESCRIPTION | UTF-8 description | 0 sats |
| PRICE | UTF-8 decimal BSV amount | 0 sats |
| PHOTO1 … PHOTO10 | Original image bytes | 0 sats |

For example, an item named Test produces the script:

```text
00 6a 08 4954454d4e414d45 04 54657374
```

The implementation chooses direct pushes or PUSHDATA1/2/4 according to payload length. It computes a single SHA-256 hash of the serialized script. This is a **script hash, not a transaction ID**. The pending publication manifest records the key, sequence, byte counts, fee estimate, zero output value and hash; its transaction ID remains null.

### Miner fees

The current estimate assumes 250 bytes of transaction overhead and 0.1 satoshi per byte:

```text
estimated transaction bytes = 250 + serialized data script bytes
estimated miner fee (sats) = ceil(estimated transaction bytes / 10)
funding estimate = sum of field miner fees
```

For Test, the value is four bytes, the script is 16 bytes and the estimate is 27 sats (₿0.00000027). No extra one-satoshi output is added. Actual fees depend on signed transaction size, funding inputs, change, miner policy and data limits. Receipt and funding overhead are not separately budgeted. A zero-value data output still requires funded inputs; change may require a spendable output.

## 4. Cryptographic identity and receipts

### Owner key

Opening the sell form or editing its inputs generates a new random secp256k1 key pair using the cryptographic library. The public key is compressed and read-only. Hover reveals the private key; clicking the public key or tooltip copies the private key. Each edit replaces the previous key; keystrokes trigger generation but are not the entropy source.

### Item key hierarchy

On Publish, the application generates an independent 64-byte random seed and derives a BIP32 key at:

```text
m/44'/236'/0'/0/0
```

The compressed public key is converted to a mainnet P2PKH address using HASH160 and Base58Check. The item seed is separate from the owner key.

### Encrypted receipt

The item seed is encrypted to the final owner public key using ephemeral secp256k1 ECDH, HKDF-SHA256 and AES-256-GCM. The receipt includes the ephemeral public key, random 32-byte salt, 12-byte nonce, ciphertext, authenticated metadata (version, item ID, item address and owner public key), and owner address. It is saved locally and can be exported as JSON. The encryption context is MATO-item-receipt-v1.

The intended recovery model requires the corresponding owner private key. There is no implemented receipt decryption interface or on-chain receipt transaction. The seed byte array is cleared after the encryption attempt, but JavaScript cannot guarantee complete secret erasure. The final owner private key is cleared from the UI after successful QR generation.

## 5. Payments and UTXO model

Current funding requests use a bitcoin: URI containing the newly generated **item address** and estimated miner fees. They do not use a separate platform revenue wallet. The purchase flow defaults to the item address; optionally entering the item's seed derives a child at m/44'/236'/0'/0/n using the local order counter. That counter tracks requests, not verified purchases.

The intended production architecture separates these responsibilities:

| Payment | Intended recipient | Intended key custody |
| --- | --- | --- |
| Publication fee | Platform owner | Platform wallet |
| Item sale | Seller | Seller wallet |
| Miner fee | Miner | Funded transaction inputs |

A platform xpub or wallet integration could supply fresh publication addresses without exposing platform private keys. A compatible seller wallet should derive item-specific receiving keys and prove ownership without sharing secrets. Verified funding UTXOs would then support signing and broadcasting the data transactions, with transaction references linking the listing fields and ownership receipt. None of this wallet integration, platform fee routing or UTXO spending is implemented yet.

## 6. Implementation stack

| Component | Current implementation |
| --- | --- |
| Frontend | Single index.html with HTML, CSS and JavaScript modules |
| Persistence | IndexedDB: mato-marketplace-v2 / listings |
| HD derivation | @scure/bip32 1.7.0 |
| Elliptic curve | @noble/curves 1.9.7 |
| Address hashing | @noble/hashes 1.8.0 |
| Receipt encryption | Browser Web Crypto API |
| QR rendering | qrcodejs 1.0.0 |
| Hosting target | GitHub Pages |

The cryptographic modules are loaded from esm.sh and QRCode from cdnjs. No backend or build pipeline is required by the current page. Listing records include a UUID, local item index, name, description, integer satoshi price stored as a string, address, public key, image blobs, order counter, publication manifest, status and encrypted receipt. Pending listings are excluded from The Closet; no current payment-confirmation path promotes them.

## 7. Run locally

Clone the repository and serve the static page:

```sh
git clone https://github.com/traverseconsulting/mato-nepal.git
cd mato-nepal
python3 -m http.server 8000
```

Open http://localhost:8000 in a modern browser. Internet access is required for CDN dependencies. Use localhost or HTTPS for secure-context browser APIs. Test form editing, fee calculations, key rotation, receipt export and QR generation without sending funds.

## 8. Security and production readiness

- Browser-generated keys are not external-wallet-controlled keys. Hover and clipboard exposure are unsafe for production; copying before the last edit captures an obsolete key.
- The purchase form accepts a private seed; replace this with wallet-based or public child derivation before production.
- Receipt recovery must be implemented and tested before accepting funds. CDN dependencies require supply-chain hardening and review.
- Public OP_RETURN content is not private or reliably erasable. Never publish private keys, shipping addresses or sensitive personal data.
- Validate fee quotes, transaction size, miner acceptance, funding and change handling, network selection, replay protection, ownership proofs and duplicate payments.
- Resolve raw form text versus trimmed listing values and prevent form changes during asynchronous publication so the receipt and manifest bind to a consistent snapshot.
- Add automated cryptographic test vectors, browser integration tests and testnet end-to-end tests. No successful broadcast or deployment verification is established by this README.

## 9. Roadmap

1. Integrate seller and platform wallets; remove browser secret exposure.
2. Implement receipt recovery and verified funding detection.
3. Construct, sign and broadcast zero-satoshi keyed data outputs using funded UTXOs.
4. Bind all field transactions to a verifiable listing identifier and publish encrypted ownership receipts.
5. Index verified listings from the network and expose them in The Closet across devices.
6. Verify direct seller payments, implement order lifecycle and private fulfillment coordination.

---

**MATŌ — The Open Marketplace**  
Documentation based on the committed index.html at the time of writing (application commit ee88072). The intended architecture is explicitly distinguished from the implemented prototype.

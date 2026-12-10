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
- **Purchase:** Open an existing listing and request a payment QR after entering buyer name and shipping address. The current code prepares encrypted customer-field templates and exports them locally; no payment QR or broadcast is enabled.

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

## 5.1 Progressive Fee Halving Settlement Protocol (proposed)

A purchase opens an outstanding settlement obligation. For example, a 5 BSV purchase starts with a proposed fee of 0.5 BSV (10% of the purchase price). Each subsequent qualifying transaction within the same block-aligned settlement round halves the previous fee, rounded down to whole satoshis, with a minimum of one satoshi. This is a proposed application-level fee schedule, not a change to Bitcoin consensus or a guaranteed miner quote.

### Fee schedule

```text
P = 500,000,000 sats
F(1) = floor(P / 10)
F(n+1) = max(1, floor(F(n) / 2))
```

| Transaction | Fee (BSV) | Fee (sats) |
| ---: | ---: | ---: |
| 1 | 0.5 | 50,000,000 |
| 2 | 0.25 | 25,000,000 |
| 3 | 0.125 | 12,500,000 |
| 4 | 0.0625 | 6,250,000 |
| 10 | 0.00097656 | 97,656 |
| 20 | 0.00000095 | 95 |
| 25 | 0.00000002 | 2 |
| 26 onward | 0.00000001 | 1 |

The geometric portion approaches 1 BSV before integer rounding and the minimum fee. The first 26 fees sum to 99,999,988 sats; one million transactions in one round cost 100,999,962 sats (1.00999962 BSV) in scheduled fees, plus the 5 BSV purchase principal and any separate network costs. After the floor is reached, every additional event adds one satoshi; total fees are not capped at 1 BSV. This illustrates declining marginal cost, not demonstrated network throughput.

### Block-aligned settlement

```mermaid
flowchart TD
    A[Open 5 BSV purchase obligation] --> B[Fund and authorize event]
    B --> C[Apply next halved fee]
    C --> D[Validate and broadcast transaction]
    D --> E{Obligation paid in full?}
    E -->|No| B
    E -->|Yes| F[Close obligation]
    D --> G[BSV block confirmation and reconciliation]
    G --> H[Settle confirmed transaction fees and payments]
    H --> I[Reset fee schedule for next block round]
```

Reconcile confirmed transactions and collected fees at each BSV block, approximately every ten minutes on average, not a fixed ten-minute deadline. The fee sequence resets at each new canonical BSV block, even if the purchase principal remains outstanding. Each round must settle its transaction-level fees independently of the outstanding purchase balance. Bitcoin originally awarded a 50 BTC block subsidy to the successful miner, in addition to included transaction fees. The proposed schedule seeks fair miner compensation through transaction fees as subsidies decline. Actual miner fees must be funded in each transaction and are collected by the miner through the block coinbase; a later application reconciliation cannot retroactively pay an unfunded miner fee. Unconfirmed transactions require explicit carryover or expiry rules. Partial principal payments reduce the outstanding purchase balance if that settlement model is adopted. Each event must bind to a unique obligation ID, sequence number, previous state and authorized payment; retries must not advance the sequence twice. Canonical confirmed state and reorganization handling are required.

### Miner fees and infrastructure rewards

Separate the seller principal, application-level progressive fee and actual miner fee. A Bitcoin miner receives the difference between transaction inputs and outputs; MATŌ cannot redirect that fee after mining. A one-satoshi miner fee is only possible if the relevant miner accepts the transaction at that price. If the progressive fee is instead paid into a spendable infrastructure pool, it can support the proposed validation-based reward mechanism: one eligible entry per uniquely claimed validation opportunity, fresh participation public key, frozen candidate set before a subsequent block-derived seed, and one deterministic randomly selected winner receiving the net collected pool. This is a proposed extension, not an implemented payout mechanism.

### Implementation and open questions

- Define funded UTXOs or enforceable payment commitments securing the unpaid principal and fees; do not permit unlimited unfunded obligations.
- Define partial payment accounting, block-boundary sequence reset, expiry, cancellation, concurrent event ordering and settlement authorization.
- Test miner acceptance, transaction size, dependency limits, throughput and actual costs on testnet. Millions of transactions within a block interval are a design goal, not a verified capability.
- Prevent duplicate claims, replay, artificial fee-decay events and unpaid fees; determine whether cheap later events justify the initial fee.
- Keep customer names, shipping addresses and emails off public transaction data.
- Verify reward eligibility, candidate completeness, randomness limitations, custody and payout enforcement before distributing funds.

No progressive fee calculation, funded settlement contract, network broadcast or reward distribution is implemented by this documentation change.

## 5.2 Event-driven rolling UTXO settlement (proposed)

Every application button activation is a new event with a fresh independent secp256k1 key pair and a clear-text OP_FALSE OP_RETURN containing the public button label. Never include customer names, shipping addresses, email, secrets or arbitrary form values. The order lifecycle carries the full 5 BSV principal from one spendable output to the next, using separate funded inputs for fees. The final authorized receipt event releases the principal to the seller. Before checkout, clicks require independent fee funding and cannot spend a nonexistent purchase UTXO.

Each canonical BSV block begins a new fee round (approximately ten minutes on average). For a 5 BSV obligation the initial scheduled fee is 0.5 BSV; subsequent events halve to a one-satoshi floor. The geometric portion approaches another 0.5 BSV, but fees beyond the floor accumulate without bound. This creates an intended incentive for timely peer-to-peer settlement, not a guaranteed economic outcome.

```mermaid
flowchart LR
 A[Funded order UTXO] --> B[Click: OP_RETURN label]
 B --> C[Fresh key and 5 BSV successor output]
 C --> D[Next authorized event]
 D --> B
 C --> E[Customer receipt and seller settlement]
 B --> F[Propagation and miner validation]
 F --> G[Canonical block and fee reset]
```

Native miner fees are input value minus output value and are collected by the miner that includes the transaction. The latest confirmed coinbase transaction may expose a payout script or public key identifier; it need not contain a public key, may have multiple outputs, and does not identify the next miner. Explicit payments to a previous miner are separate from native fees and require an agreed incentive policy. Do not infer a receiving key from arbitrary coinbase data.

Teranode integration is intended to submit funded, signed transactions through supported propagation interfaces; miners construct their own subtrees. Millions of events/subtrees are a scaling objective, not measured capacity. Sequential spending creates dependency chains and potential contention; independent orders can progress in parallel. Verify miner policy, dependency handling, funding, canonical block tracking and reorg recovery.

The rolling principal must be protected by enforceable authorization and recovery rules, not merely transferred to discarded random private keys. Define buyer/seller authorization, key custody, delivery disputes, timeout/refund, double-spend protection and fee funding before using real funds. A button label is an event assertion, not proof of delivery.

The first implementation milestone is a browser-only click journal with fresh public keys and serialized OP_RETURN scripts. It is not a signed or funded transaction, does not broadcast, and does not move principal. Block-based fee resets, coinbase identification and actual settlement require a verified network integration.

## 5.3 Six-transaction checkout protocol (current prototype; superseded economic design)

This supersedes the percentage-based checkout fee example and unlimited one-satoshi continuation for the checkout flow. Each item has six logical events: view item (59 sats), add to cart (29), name (14), shipping address (7), email (3), checkout (1). Total scheduled fees: 113 sats per item. At the sixth event initiate funding/settlement; do not continue at the floor. A new canonical block resets the network round; handling a checkout crossing that boundary remains to be implemented.

Each event has a fresh independent secp256k1 key and a separate serialized transaction template. Public labels are clear text; name, address and email use separate encrypted OP_RETURN payloads. Use ephemeral ECDH with the intended seller public key, HKDF-SHA256 and AES-256-GCM with random salt and nonce and authenticated item/event context. The chain is public; encryption protects payload contents, not metadata. Seller key ownership and recovery must be verified before real use. Never publish plaintext customer information or private keys.

Field edits replace pending drafts; checkout prepares the six logical events per selected item, rather than recording every keystroke. Multi-item carts use independent sequences. A 5 BSV item requires 5.00000113 BSV for principal and scheduled fees, excluding funding and later fulfillment costs. The intended single funding request must fund a signed chain that forwards principal and fee reserve, broadcasts each transaction individually and ultimately locks principal under an authorized fulfillment contract. Miner acceptance at one satoshi is not guaranteed.

Current milestone: local unsigned templates with placeholder inputs, encrypted customer fields, fresh keys, calculated template hashes and copy controls. No funded chain, block tracking, single funding QR, or actual broadcast is implemented. Existing seller QR requests cover principal only and must not be mistaken for settlement of this protocol.

## 5.4 Eight-event fee cycles, overlay ledger and Teranode integration (proposed)

This is an earlier economic architecture, superseded where inconsistent by section 5.5, and supersedes the earlier six-event, percentage-fee and block-reset proposals. Those sections describe historical designs and the current prototype, not the new protocol.

### Economic cycle and fee allocation

Each logical event creates a fresh independent secp256k1 key and a transaction. The combined fee budget for successive events is 128, 64, 32, 16, 8, 4, 2, 1 sats. At event eight the application closes the cycle; event nine starts at 128 sats regardless of block timing. Checkout initiates settlement; commercial fulfillment may span multiple cycles. The prototype maps eight events to View item, Add to cart, Name, Address, Email, Review order, Confirm order and Checkout. The full principal is forwarded with separately funded fees.

| Event | Combined sats | Miner allocation | Overlay allocation |
|---|---:|---:|---:|
| 1 | 128 | 64 | 64 |
| 2 | 64 | 32 | 32 |
| 3 | 32 | 16 | 16 |
| 4 | 16 | 8 | 8 |
| 5 | 8 | 4 | 4 |
| 6 | 4 | 2 | 2 |
| 7 | 2 | 1 | 1 |
| 8 | 1 | 1 | 0 |
| Total | 255 | 128 | 127 |

Proposed rounding rule: alternate the final satoshi allocation in successive cycles, yielding 255 sats for each network per 16 events. This is accounting, not a promise that zero-fee or one-sat transactions will be relayed. Aggregate overlay allocations into spendable outputs or funded payment channels; do not create dust outputs for every event. Miner fees are input value minus output value and cannot be redirected from coinbase by application rules. Overlay rewards must be separately funded. A miner agreement or higher actual fee budget may be necessary; never broadcast below applicable policy without acceptance. Funding, payout and fulfillment overhead are excluded.

At a hypothetical sustained 1,000,000 events/s, assuming one transaction per event and 600 seconds per block, 600 million transactions form 75 million cycles. Combined fees are 191.25 BSV, of which 95.625 BSV goes to miners and 95.625 BSV to overlay infrastructure under the proposed split. This is a scenario, not measured capacity or guaranteed revenue. Actual blocks vary in duration and inclusion; reconcile confirmed fees at each canonical block, carry pending events forward, and reverse orphaned confirmations on reorganization. The fee-cycle counter does not reset at a block boundary.

### Public event ledger and private overlay ledger

The overlay is a distributed application-specific view of Bitcoin transactions, not an alternative consensus chain. Public OP_RETURN events contain protocol version, event type and non-sensitive references or commitments. Name, shipping address and email are separate encrypted payloads using fresh ephemeral keys and seller-authorized decryption; preferably retain sensitive ciphertext off-chain and anchor randomized commitments on BSV. A private overlay ledger means restricted payload access, not a private blockchain or hidden public transaction metadata. Public events and proofs may be replicated openly; authorized parties replicate private records. Never publish plaintext customer data or secrets. Encryption does not eliminate metadata leakage or permanent ciphertext exposure.

Independent overlay nodes discover peers, receive signed events, verify transaction structure, signatures, UTXO dependencies, application state transitions, fee accounting and deduplication, then index and relay accepted records. Nodes may use BSV overlay topic managers, lookup services, SHIP/SLAP discovery and GASP/BEEF synchronization where supported. Each node maintains its own local event, order, header, proof, fee and reward indexes; no shared writable file is required. Verify inclusion with Merkle paths against validated canonical headers; inclusion alone does not establish completeness, application validity or availability of private data. Reconcile missing events through peers and authenticated manifests. Authorized recipients verify decrypted payloads against commitments.

### Application subtrees and rewards

Overlay nodes can batch validated event IDs into deterministic Merkle trees, publish signed manifests containing ordered IDs, root, count, protocol version and round, and optionally anchor roots in BSV transactions. These application subtrees are distinct from native Teranode subtrees. The overlay submits individual funded Bitcoin transactions through supported ingress; miners independently validate and construct their own native subtrees. An application root does not guarantee inclusion of its leaves or entitle its creator to a native miner reward.

The overlay share funds application validation, replication and availability. Proposed reward accounting credits only confirmed funded allocations and eligible nonduplicate validation receipts; settle the pool after the relevant canonical block with a confirmation policy and reorg handling. The distribution among overlay nodes, proof of useful work, Sybil resistance, payout authorization and custody are open design questions. A subtree manifest alone is not proof of useful work or entitlement. No claim of trustless automatic payout is made.

### BSV Teranode architecture

Teranode is BSV node software organized into specialized services. Transaction ingress feeds validation against Bitcoin rules and UTXO state; accepted transactions are grouped into native subtrees for ongoing peer propagation. Block templates reference those batches; mining supplies proof of work, and receiving nodes validate the resulting block and update chain state. Transaction/subtree storage and UTXO storage support the pipeline, while the Asset Server exposes data for external retrieval. Parallelizable services can scale independently; block assembly and blockchain state remain stateful coordination points. Native subtree sizes are configurable powers of two; the documented initial setting is 1,048,576 transaction IDs, not a fixed application batch size.

```mermaid
flowchart TD
 A[MATŌ events and fresh keys] --> B[Fee cycle and funded transaction chain]
 B --> C[Distributed overlay validation]
 C --> D[Application Merkle manifests and private authorized records]
 C --> E[Teranode Propagation]
 E --> F[Validator and UTXO store]
 F --> G[Block Assembly and native subtrees]
 G --> H[Mining proof of work]
 G --> I[Peer subtree validation]
 H --> J[Block Validation]
 I --> J
 J --> K[Blockchain state and canonical headers]
 K --> L[Asset Server and proof retrieval]
 L --> C
 K --> M[Confirmed fee reconciliation]
 M --> N[Overlay reward pool payout]
```

Official architecture references (accessed 2026-12-10):
- [Teranode architecture overview](https://bsv-blockchain.github.io/teranode/topics/architecture/teranode-overall-system-design/)
- [Microservices overview](https://bsv-blockchain.github.io/teranode/topics/architecture/teranode-microservices-overview/)
- [Native subtree data model](https://bsvblockchain.com/docs/nodes/teranode/topics/datamodel/subtree-data-model/)

### Implementation boundary

The marketplace prepares eight unsigned local checkout templates per item at checkout, with the proposed fee split and an unsigned local Merkle manifest in the exported order receipt. Review order and Confirm order are logical template events, not separate UI clicks. Alternating rounding applies within a cart only; global cycle persistence is not implemented. Funded rolling UTXOs, overlay synchronization, actual miner integration, confirmation tracking and reward payouts remain proposed. First test with synthetic data and two independent overlay nodes, verify funded testnet transactions and miner policy, then test duplicate claims, missing data, privacy, reorgs and payout conservation before real funds.

## 5.5 Seller-funded publication contract and distributed platform fees (latest proposed architecture)

This section supersedes earlier economic assumptions that the buyer funds application click fees or that purchase principal is forwarded before purchase. The example product price is 50 BSV; actual prices remain listing-specific.

### Publication and purchase

The seller publishes independent public Bitcoin transactions for photographs (up to eight), item name, description and price. Public text is clear-text OP_FALSE OP_RETURN; photographs are binary payloads. Build a photograph subtree, then combine its root with the other transaction hashes using double SHA-256 into a higher-level application Merkle tree. Preserve ordered leaves, subtree structure and proofs. The payment request references the publication manifest and its commitment; the root alone cannot recover the data. Recalculate the final root from funded, signed transaction IDs.

The seller funds the publication and the applicable lifecycle fee reserve. After the required publication transactions and contract are confirmed, the listing is locked under a proposed purchase contract committing to the listing ID, final product root, seller payment script, price (5,000,000,000 sats in the 50 BSV example), and authorization rules. The buyer pays exactly the listed product price, with no additional MATŌ overlay or publication fee. A valid purchase spends the listing's single-use contract state and pays the full 50 BSV to the seller, with the seller-funded reserve covering the required network and overlay fees. A payment to an unrelated address or a QR scan does not unlock the contract. Define atomic spend conditions, buyer authorization, cancellation, refund, inventory and delivery/dispute rules before deployment. The seller need not deposit the 50 BSV product principal merely to list an item; the buyer supplies it at purchase. Ordinary external wallet funding transactions may still incur wallet/network fees unless sponsored.

### Fee allocation and node economics

Let F be the combined scheduled fee budget, separate from the product price. Allocate approximately F/2 to BSV miners and F/2 to the MATŌ overlay platform, funded by the seller. The existing eight-event schedule remains 128, 64, 32, 16, 8, 4, 2, 1 sats, then resets to 128; alternate the odd final satoshi across cycles as described in section 5.4. Byte-based publication costs and actual miner acceptance must be accounted for separately when quoting the seller reserve. The aggregate seller quote is not a single native fee for independent transactions.

| Flow | Payer | Recipient |
| --- | --- | --- |
| Product price: 50 BSV | Buyer | Seller |
| BSV miner allocation | Seller | Miner including the transaction, via native input-minus-output fees |
| Overlay allocation | Seller | MATŌ platform reward pool |

For example, a combined 256-sat fee budget allocates 128 sats to miners and 128 sats to the overlay; the buyer pays 50 BSV and the seller receives 50 BSV gross sale proceeds, having separately funded the 256 sats. The example is illustrative, not a miner fee quote. Actual miner fees may exceed the scheduled allocation; require a sufficient seller reserve or a supported miner agreement. Overlay fees are separate spendable outputs or aggregated funded obligations, not a diversion of native miner fees.

As the application scales, the overlay pool is distributed among eligible MATŌ node operators that validate, index, replicate and serve application data and proofs. Reconcile funded allocations against canonical blocks (approximately ten minutes on average), deduplicate eligible work, and reverse orphaned credits on reorganization. The allocation formula, eligibility, proof of useful work, Sybil resistance, payout cadence and authorization remain open; equal division among nodes is not assumed. Native BSV consensus remains independent of the application reward mechanism.

```mermaid
flowchart TD
 S[Seller publishes and funds fee reserve] --> P[Independent public transactions and product Merkle root]
 P --> L[Confirmed locked listing contract]
 L --> B[Buyer pays 50 BSV]
 B --> U[Authorized purchase unlocks listing]
 U --> R[Seller receives 50 BSV]
 S --> F[Combined fee budget]
 F --> M[BSV native miner fees]
 F --> O[Overlay platform pool]
 O --> N[Eligible MATŌ node operators]
```

### Implementation boundary

This is the intended architecture, not a deployed smart contract. The browser prototype now excludes product principal from the seller publication quote and excludes scheduled fees from the buyer checkout quote. The seller quote reserves the estimated byte-based native publication fee plus a matching overlay allocation, and splits the application click fees and one 255-sat lifecycle cycle between miners and overlay. This is a local estimate, not a funded reserve. Each new listing stores an unsigned single-use contract draft referencing its template Merkle root, seller key and price; its state remains awaiting-publication. It generates unsigned templates, a local product Merkle commitment and a testnet payment QR, with API-based confirmation polling for receipt activation. The QR does not yet reference the full manifest, and payment confirmation alone does not prove publication or contract creation. Implement seller-funded transaction construction, enforceable purchase locking, manifest retrieval, verified mining, fee sponsorship and node payout accounting before accepting real funds.

## 5.6 Authenticated seller discovery and non-custodial ECDH payments (proposed)

This extends section 5.5. MATŌ learns an authorized seller public key from the seller's publication-fee payment and associated wallet authorization, rather than asking the seller to enter an owner key. The seller pays publication and lifecycle fees; the buyer pays only the listed product principal (50 BSV in the example). MATŌ and its overlay nodes never need the seller's spending private key or custody of the sale proceeds.

### Seller registration through publication

1. Create a unique publication request committing to the listing ID, network, template Merkle root, price, fee amount and nonce.
2. The seller's compatible wallet pays the fee QR. Retrieve the confirmed funding transaction and verify the expected output, amount, network and inclusion.
3. For supported P2PKH inputs, extract the spending public key and validate it against the previous output and signature. Do not assume the first input identifies the seller: multiple inputs, custodial wallets and other script types require explicit wallet authorization.
4. Require a seller signature over a domain-separated registration message binding the authorized compressed secp256k1 key, publication request, funding outpoint, listing ID, price and final signed-transaction Merkle root. The wallet must retain the corresponding private key and support payment discovery. If the funding key cannot be used safely, accept a separately authorized wallet receiving key with proof of possession and authenticated binding to the publication request.
5. Overlay nodes independently validate and index this registration. Activate the locked listing only after the required publication transactions and enforceable contract state are confirmed. A fee payment alone is not proof of listing authorization or publication.

### One-time receiving keys

Let the seller's authorized private scalar be a and public key A = aG. For each purchase the buyer generates a fresh independent random scalar b and public key B = bG, using secp256k1. Both parties can compute the same ECDH point S = bA = aB.

Derive a scalar t from a domain-separated hash of the canonical shared point encoding and an unambiguous context including protocol version, network, listing ID, final product root, order nonce, A and B. Specify canonical serialization and hash-to-scalar rules in the protocol; reject invalid points, zero scalars and infinity, and regenerate the ephemeral key when necessary.

- Buyer computes the one-time receiving public key P = A + tG and its BSV P2PKH address.
- Seller computes the corresponding private key p = (a + t) mod n, where n is the secp256k1 group order.
- Buyer announces B and the derivation context through an authenticated payment announcement available to the seller. The seller can discover and derive the payment key later without being online during purchase.
- Buyer pays the full listed principal to P. Seller-funded fee inputs cover native miner fees and separate overlay allocations under section 5.5.

Neither party discloses its private scalar or shared secret. The buyer cannot derive p from its own secret and A. MATŌ can index A, B, payment references and public output scripts but cannot derive S or p from public keys alone. A compatible seller wallet must preserve the authorized key and discover announcements, including after backup restoration. Avoid private keys in QR codes, logs, public OP_RETURN or platform storage.

### Contract validation and privacy

The listing contract commits to the authorized seller key, final product root, price and single-use state. A purchase must atomically consume that state and enforce the correct payment output and amount. Ordinary ECDH does not let a public validator independently verify that P was derived from A and B: that relationship depends on a secret. Design and test an enforceable authorization or cryptographic proof mechanism (for example seller-signed receiving-key authorization or a suitable proof of correct derivation) before claiming autonomous offline contract unlocking. A seller signature at purchase time would change the offline requirement; resolving this is an explicit protocol design task. Prevent replay, substitution of payment keys, duplicate sales and unauthorized state transitions.

One-time keys provide key-level unlinkability against observers without the shared secret, not anonymity. Public announcements, listing references, amounts, timing and transaction graph analysis may link purchases. Keep customer names, shipping addresses and email encrypted or off-chain; never publish them as clear text. Wallet recovery, key compromise, revocation, cancellation and reorganization handling must be specified. Avoid reuse of the buyer ephemeral key across orders.

```mermaid
flowchart TD
 S[Seller wallet pays publication fee] --> V[Verify funding and signed seller registration]
 V --> L[Locked listing with authorized public key A]
 L --> B[Buyer generates fresh key B]
 B --> E[Buyer derives shared secret and one-time public key P]
 E --> T[Purchase payment and public key announcement]
 T --> C[Validate contract spend and mined payment]
 C --> R[Seller wallet discovers B and derives private spending key]
 C --> U[Listing marked purchased]
 V --> F[Seller-funded miner and overlay fees]
 F --> N[Eligible overlay node operators]
```

### Implementation boundary

The marketplace hides the manual recovery and owner public key controls, but still generates internal browser keys. The authenticated wallet registration, ECDH payment derivation, wallet discovery, enforceable purchase contract, funded fee sponsorship and network broadcasting are not implemented. A conventional payment QR does not establish seller authorization by itself. Test with compatible non-custodial testnet wallets, deterministic cryptographic vectors, multiple-input and malicious-key cases, offline recovery and independent overlay nodes before using real funds.

## 5.7 Single-QR multi-seller checkout (proposed)

Extend sections 5.5 and 5.6 to support a shopping cart containing products from independent sellers. One checkout produces one structured payment request, one buyer authorization and, where all contract and funding conditions can be satisfied, one atomic multi-output BSV settlement transaction. MATŌ does not receive or redistribute the purchase principal.

### Payment request and settlement

For each listing, verify its confirmed publication commitment, authorized seller key, price and unspent contract state. Generate an independent buyer ephemeral key and derive a one-time seller receiving public key using the ECDH method in section 5.6. Include the associated payment announcement and enforceable receiving-key authorization or proof. Do not reuse ephemeral keys across listings.

The QR references an authenticated, immutable, retrievable payment manifest rather than a conventional single-address Bitcoin URI. The manifest includes protocol version, network, order ID, nonce, expiry, total principal in integer satoshis, ordered listing IDs and final product Merkle roots, contract outpoints, seller payment scripts and amounts, ephemeral public keys and derivation contexts, seller-funded fee reserve references, and required authorization rules. Bind the request to a cryptographic digest and validate all fields before signing. Never include customer private information, private keys or ECDH shared secrets in the QR.

A compatible wallet retrieves and verifies the manifest, presents the total and individual outputs to the buyer, constructs the transaction with the necessary buyer and authorized seller-funded inputs, and obtains all required signatures. Validate input ownership, contract conditions, output scripts and amounts, fee sufficiency, change, expiry and replay protection. Broadcast only a fully valid transaction. A conventional single-address QR or ordinary wallet without this protocol cannot perform the consolidated checkout.

| Example output | Amount |
| --- | ---: |
| Seller A — Clay Steamer Set | 5 BSV |
| Seller B — Donabe | 5 BSV |
| Seller C — Clay Cooking Pot | 5 BSV |
| Total buyer product principal | 15 BSV |

The example assumes three distinct sellers and illustrative prices. Each listing receives its own derived output even if multiple listings belong to the same seller. Buyer change, seller reserve change and overlay outputs may also be required. Native miner fees are the difference between total inputs and outputs; overlay allocations are separate funded outputs or enforceable aggregated obligations. The seller-funded fee model and eight-event application schedule remain unchanged. The buyer contributes exactly the product principal only when the required seller fee sponsorship is available; otherwise do not silently charge the buyer additional marketplace fees.

```mermaid
flowchart TD
 C[Cart with multiple sellers] --> M[Authenticated payment manifest]
 M --> Q[Single payment QR]
 Q --> W[Compatible buyer wallet validates and authorizes]
 W --> T[Atomic multi-input multi-output BSV transaction]
 T --> A[Seller A one-time output: 5 BSV]
 T --> B[Seller B one-time output: 5 BSV]
 T --> D[Seller C one-time output: 5 BSV]
 T --> O[Seller-funded overlay allocation]
 T --> F[Native miner fee]
 T --> V[Confirmed contract spends and overlay reconciliation]
```

### Atomicity and confirmation

All selected listing states must be consumed and all required seller outputs created in the same valid transaction for atomic checkout. If a listing has already sold, a reserve is insufficient, a signature is missing or an authorization fails, reject the entire proposed settlement and regenerate the request only after explicit buyer review. The wallet and overlay nodes must validate the transaction and reconcile its confirmation against the canonical chain; handle reorganizations and avoid marking a listing sold based on QR generation alone. A receipt records the final settlement TXID, output indices, amounts, listing references, final product roots, payment announcements and confirmed fee allocations.

### Implementation boundary

The current browser prototype generates separate testnet QR previews for individual cart items from listed public keys. It does not yet implement authenticated seller key discovery, ECDH receiving addresses, consolidated manifest retrieval, seller reserve spending, atomic contract settlement or compatible wallet signing. The single-QR multi-seller protocol is the target architecture, not a live payment capability. Resolve the public verification of ECDH-derived outputs and contract authorization described in section 5.6 before accepting real funds.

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

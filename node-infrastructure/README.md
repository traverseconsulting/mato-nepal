# MATŌ Node Infrastructure — testnet protocol foundation

This is an offline protocol foundation, not a running node or payment service.
Rounds are UTC Unix time divided into 600-second epochs. Each host should generate a fresh secp256k1 key for each round and retain its private key securely until rewards are spent. Registration payloads are public OP_RETURN records. Click payloads contain only button labels.

The selection function accepts a verified registry snapshot and a future block hash. It deduplicates keys, excludes late entries and chooses the smallest SHA256(block hash bytes || compressed public key bytes). Hash bytes use displayed explorer hex order. All nodes must agree on the cutoff block and seed block; the current module does not establish that agreement or verify chain inclusion. A future indexer must implement deterministic cutoff rules, proof of key ownership, reorg handling and independently validated eligibility. One key per entry is NOT one host per entry; Sybil resistance remains unresolved. Block hashes can be biased by miners.

Next steps: funded testnet wallet and secure signing service; registration and click transaction broadcast; public chain indexer; actual mining-fee accounting separate from host rewards; buyer-approved checkout fee and funded settlement. Never expose private keys in GitHub Pages. No mainnet payments or automatic charges are enabled by this module.

Run offline tests with Node.js 18+: node --test node-infrastructure/protocol.test.mjs

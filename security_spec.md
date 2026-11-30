# Security Specification — Taj Royale Casino

## 1. Data Invariants
1. **PII Isolation**: Private user documents in `/users/{uid}` (containing `email`, `pinHash`, `savedPaymentAccount`) can only be read by the account owner (`request.auth.uid == uid`) or a verified Admin. Public rankings live exclusively in `/leaderboard/{uid}` with zero PII fields.
2. **No Self-Assigned Admin**: Users creating `/users/{uid}` are strictly constrained to `role == 'player'` and `isBanned == false`. Only verified Admins (bootstrapped owner email `adiibhatt777@gmail.com` with `email_verified == true` or existing `/admins/{uid}`) may write `/admins/{uid}`, `/gateways/{id}`, `/notices/{id}`, `/settings/{id}`, or modify another user's `role`, `isBanned`, or `balance`.
3. **Financial Approval Gate**: Players creating `/transactions/{txId}` for `deposit` or `withdrawal` MUST create them with `status == 'pending'`. Only Admins can transition transactions to `completed` or `rejected`. Players can never create `admin_adjust` transactions.
4. **Immutable Audit Logs**: `/game_rounds/{roundId}` cannot be updated or deleted by players once created.
5. **Strict Path & Payload Bounds**: Every document ID validates against `^[a-zA-Z0-9_\\-]+$` (`<= 128` chars), every string enforces `.size()` limits, and `keys().hasAll` + `keys().hasOnly` blocks shadow/ghost fields.
6. **Temporal Integrity**: `createdAt` and `updatedAt` fields use server `request.time` validation on creation and updates.
7. **Query Isolation**: Every `allow list` on private collections (`/game_rounds`, `/transactions`, `/tickets`) enforces `isAdmin() || resource.data.uid == request.auth.uid`; `/users` list is strictly `isAdmin()`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Self-Admin Escalation**: Player sends `users/{uid}` create with `role: "admin"`.
2. **Shadow Ghost Field**: Player sends `users/{uid}` update with extra field `isSuperUser: true`.
3. **Email Spoofing**: Unverified token with `email: "adiibhatt777@gmail.com"` and `email_verified: false` attempts admin read on `/users`.
4. **PII Cross-Read**: Player A requests `get /users/playerB`.
5. **Users Collection Scrape**: Player A requests `list /users`.
6. **Self-Approved Deposit**: Player creates `/transactions/tx1` with `type: "deposit", status: "completed"`.
7. **Self-Approved Withdrawal**: Player updates `/transactions/tx1` changing `status` from `"pending"` to `"completed"`.
8. **Cross-User Transaction Forgery**: Player A creates `/transactions/tx2` with `uid: "playerB"`.
9. **Path ID Poisoning**: Player creates `/game_rounds/` with a 500-char invalid ID containing `$` or `/`.
10. **Game Round Tampering**: Player updates `/game_rounds/r1` changing `outcome` from `"loss"` to `"win"`.
11. **Unauthorized Gateway Hijack**: Non-admin player updates `/gateways/easypaisa` changing `accountNumber`.
12. **Client Timestamp Spoofing**: Player creates `/tickets/t1` with `createdAt` set to a fake past client timestamp instead of `request.time`.

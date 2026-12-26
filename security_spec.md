# Security Specification — Rumo (Finanças Pessoais)

## 1. Data Invariants
- Todo documento financeiro reside sob `/users/{userId}/...` e pertence exclusivamente ao usuário autenticado e com e-mail verificado (`request.auth.uid == userId && request.auth.token.email_verified == true`).
- O documento `/users/{userId}` contém PII (`email`) e só pode ser lido/escrito pelo próprio dono (`isOwner(userId)`).
- Campos `ownerId`, `userId` e `createdAt` são imutáveis após a criação.
- Timestamps `createdAt` e `updatedAt` exigem igualdade estrita com `request.time`.
- IDs de caminho (`userId`, `accountId`, `cardId`, `categoryId`, `transactionId`, `budgetId`, `goalId`, `paymentId`) validam regex `^[a-zA-Z0-9_\-]+$` e tamanho `<= 128`.
- Todas as listas (`subcategories`, `splits`, `tags`) possuem limites rígidos de tamanho (`<= 15` / `<= 10`) e checagem de tipo no primeiro elemento quando não vazias.
- Todas as strings possuem limites `.size()` explícitos e URLs de anexos exigem `""` ou `https?://`.
- Consultas `list` nas subcoleções de usuário exigem explicitamente `isOwner(userId) && resource.data.ownerId == request.auth.uid`.
- Nenhum campo extra ("shadow field") é aceito em `create` (`hasOnly`) nem em `update` (`affectedKeys().hasOnly(...)`).

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read** em `/users/alice/transactions/tx1`.
2. **Cross-user read** por `bob` em `/users/alice` (tentativa de leitura de PII `email`).
3. **Unverified email write** por `alice` (`email_verified: false`) criando conta.
4. **Shadow field on create** em `/users/alice/accounts/acc1` com campo extra `"isAdmin": true`.
5. **Owner spoofing** em `/users/alice/transactions/tx1` com `"ownerId": "bob"`.
6. **Immutable field mutation** atualizando `ownerId` ou `createdAt` em `/users/alice/goals/g1`.
7. **Forged client timestamp** criando `/users/alice/budgets/b1` com `createdAt` no passado.
8. **ID poisoning** criando `/users/alice/cards/` + string de 200 caracteres inválidos.
9. **Oversized array DoS** em `/users/alice/transactions/tx1` com 25 itens em `tags`.
10. **Negative / zero amount** criando transação com `amount: -100`.
11. **Malformed attachmentUrl** criando transação com `attachmentUrl: "javascript:alert(1)"`.
12. **Blanket list query** por `bob` listando `/users/alice/transactions`.

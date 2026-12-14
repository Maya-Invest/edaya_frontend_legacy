# Shared frontend API adapters

This workspace is the shared boundary to the prepared client. `createIdentityAPI(origin, send)` constructs the account transport, one token manager and an audience-bound bearer transport. Create a separate instance per application origin and lifetime. The application composition module owns session invalidation. School and platform header policies remain separate.

`createInvitationAdapter(transport)` exposes the generated public claim operations. Define each capability interface in the consuming application and pass the adapter into the service factory. Keep wire types type-only and supply a recording transport in tests. Run `bun repo test contract` at the repository root after client preparation.

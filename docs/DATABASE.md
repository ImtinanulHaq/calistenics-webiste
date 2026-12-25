# Data model

```mermaid
erDiagram
    User ||--o| Application : submits
    User ||--o{ Registration : holds
    User o|--o{ Message : sends
    Entry ||--o{ Registration : event
    Entry o|--o{ Entry : location
    Media o|--o{ Entry : primary
    Media }o--o{ Entry : additional
    User {
      uuid id PK
      string email UK
      uuid version
      string role
    }
    Entry {
      uuid id PK
      string kind
      string slug
      timestamp starts
      int capacity
    }
    Challenge {
      uuid id PK
      string purpose
      string digest
      int attempts
    }
    Seed {
      string key PK
    }
    Audit {
      bigint id PK
      uuid actor
      string action
    }
```

All public record identifiers are UUIDs. User addresses are lowercased and constrained by a lower-case unique index. Signup data exists on a challenge until verification and password creation. The session stores its pending UUID. Purging challenges after 24 hours also clears abandoned signups. Expiry for verification is 10 minutes.

Entries have a composite unique constraint on kind and slug and a publication index. Times are stored in UTC. Pakistan event input includes a +05:00 offset. A row lock around the capacity check and insert serialises reservations. An additional database constraint covers user and event together.

Account deletion cascades to applications, reservations and linked messages. Audit references are UUID values and survive deletion. Contact messages from visitors are unlinked. Content deletion is soft. Referenced primary media and event locations are protected. The API checks many-to-many references before deleting files. The seed ledger prevents restart from recreating a removed default.

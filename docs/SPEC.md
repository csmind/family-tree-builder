# FamilyTreeBuilder — Technical Specification v2

## 1. Overview

FamilyTreeBuilder is a SaaS web application for building, importing, collaborating on, and sharing interactive family trees. Users create a tree, add relatives via an interactive diagram, and optionally import GEDCOM files. Collaboration is role-based. Trees with 600+ members require a paid subscription.

**Stack:** React 18 + Vite · Tailwind CSS v4 + shadcn/ui · family-chart (D3) · Supabase (Auth, Postgres, Storage, Realtime) · Netlify (hosting) · Stripe (billing)

---

## 2. Architecture

```
┌─────────────────────────────────────────────────┐
│  Netlify (static hosting)                       │
│  React SPA + Netlify Functions (Stripe webhook) │
└──────────────────┬──────────────────────────────┘
                   │ HTTPS
┌──────────────────▼──────────────────────────────┐
│  Supabase                                        │
│  ├── Auth (email/password, OAuth)                │
│  ├── Postgres (RLS-protected tables)             │
│  ├── Realtime (broadcast tree changes)           │
│  ├── Storage (person photos, GEDCOM uploads)     │
│  └── Edge Functions (GEDCOM parsing, image export)│
└──────────────────────────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────┐
│  Stripe (subscriptions + one-time exports)       │
└──────────────────────────────────────────────────┘
```

### Why this architecture

| Decision | Reasoning |
|----------|-----------|
| React + Vite | family-chart has first-class React support. Vite for fast dev/build. |
| Supabase over custom backend | Auth, DB, storage, realtime in one. RLS handles permissions without a backend API layer. |
| Supabase Edge Functions | For heavy compute (GEDCOM parse, image export). No 10s timeout limitation like Netlify Functions. |
| Netlify for hosting | Static SPA deploy. Simple. Netlify Functions only for Stripe webhooks (which must be public endpoints). |
| family-chart (D3) | Purpose-built for family trees. Pan/zoom/touch, multiple layouts, edit APIs, framework-agnostic. MIT licensed. |
| Tailwind + shadcn/ui | Utility-first CSS + accessible component primitives. Fast to build, easy to customize. |

---

## 3. Database Schema

All tables live in Supabase Postgres with RLS enabled.

### 3.1 Core Tables

```sql
-- Users are managed by Supabase Auth (auth.users)
-- We extend with a profiles table

CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE trees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  privacy TEXT NOT NULL DEFAULT 'private' CHECK (privacy IN ('private', 'public')),
  root_person_id UUID, -- set after first person is created
  member_count INT DEFAULT 0,
  subscription_status TEXT DEFAULT 'free' CHECK (subscription_status IN ('free', 'active', 'past_due', 'canceled')),
  stripe_subscription_id TEXT,
  stripe_customer_id TEXT,
  created_by UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE tree_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tree_id UUID NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'member', 'viewer')),
  invited_email TEXT, -- for pending invites
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(tree_id, user_id)
);

CREATE TABLE persons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tree_id UUID NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  first_name TEXT,
  last_name TEXT,
  display_name TEXT NOT NULL, -- computed or manual
  gender TEXT CHECK (gender IN ('male', 'female', 'other', NULL)),
  birth_date DATE,
  birth_place TEXT,
  death_date DATE,
  death_place TEXT,
  notes TEXT,
  photo_path TEXT, -- Supabase Storage path
  gedcom_id TEXT, -- original GEDCOM INDI identifier (for import tracking)
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tree_id UUID NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  person1_id UUID NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  person2_id UUID NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('parent_child', 'partner')),
  subtype TEXT, -- parent_child: 'biological', 'adoptive' | partner: 'married', 'divorced', 'partner'
  start_date DATE, -- marriage date, adoption date, etc.
  end_date DATE, -- divorce date, etc.
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  -- For parent_child: person1 = parent, person2 = child
  -- For partner: order doesn't matter
  CONSTRAINT no_self_relationship CHECK (person1_id != person2_id)
);

CREATE TABLE changelog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tree_id UUID NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES profiles(id),
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'merge', 'import')),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('person', 'relationship', 'tree')),
  entity_id UUID,
  changes JSONB, -- { field: { old: ..., new: ... } }
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### 3.2 Indexes

```sql
CREATE INDEX idx_persons_tree ON persons(tree_id);
CREATE INDEX idx_relationships_tree ON relationships(tree_id);
CREATE INDEX idx_relationships_person1 ON relationships(person1_id);
CREATE INDEX idx_relationships_person2 ON relationships(person2_id);
CREATE INDEX idx_tree_members_tree ON tree_members(tree_id);
CREATE INDEX idx_tree_members_user ON tree_members(user_id);
CREATE INDEX idx_changelog_tree ON changelog(tree_id);
CREATE INDEX idx_changelog_created ON changelog(created_at DESC);
CREATE INDEX idx_persons_name ON persons(tree_id, display_name);
```

### 3.3 RLS Policies (Summary)

| Table | SELECT | INSERT | UPDATE | DELETE |
|-------|--------|--------|--------|--------|
| trees | member of tree OR public tree | authenticated user | admin only | admin only |
| tree_members | member of tree | admin only | admin only | admin only |
| persons | member of tree | admin or member | admin or member | admin or member |
| relationships | member of tree | admin or member | admin or member | admin or member |
| changelog | member of tree | system (via service role) | never | never |
| profiles | own profile | own profile | own profile | never |

### 3.4 Key Constraints

- Persons are **tree-scoped** — a person belongs to exactly one tree.
- Person IDs are UUIDs, globally unique but not reusable across trees.
- `member_count` on trees is maintained via a Postgres trigger on persons INSERT/DELETE.
- When `member_count > 600` and `subscription_status != 'active'`, person INSERT is blocked by RLS.

---

## 4. Relationship Model

### 4.1 Stored Relationships

| Type | Subtype | person1 | person2 |
|------|---------|---------|---------|
| `parent_child` | `biological` | parent | child |
| `parent_child` | `adoptive` | parent | child |
| `partner` | `married` | either | either |
| `partner` | `divorced` | either | either |
| `partner` | `partner` | either | either |

### 4.2 Derived Relationships (Not Stored)

These are computed from the graph at query/render time:

- **Siblings** — share at least one parent
- **Half-siblings** — share exactly one parent
- **Step-parent** — partner of a biological parent, no parent_child link to the child
- **Grandparent/grandchild** — two parent_child hops
- **In-laws** — via partner + parent_child traversal

### 4.3 Integrity Rules

- A person can have 0-2 parents (biological). Adoptive parents are additional.
- A person can have N partners (over time).
- Deleting a person with children: confirm dialog, optionally reassign children or cascade.
- No circular parent-child relationships (enforced by app logic, not DB constraint).

---

## 5. GEDCOM Import

### 5.1 Scope

- **GEDCOM 5.5.1** only (de facto standard, 95%+ of real-world files).
- GEDCOM 7.0 support deferred.
- Import only — no export in MVP.

### 5.2 Flow

1. User uploads `.ged` file via UI (max 10MB).
2. File stored temporarily in Supabase Storage.
3. Supabase Edge Function parses the file:
   - Extract INDI records → create `persons` rows
   - Extract FAM records → create `relationships` rows
   - Map GEDCOM fields to our schema
   - Track original GEDCOM IDs in `gedcom_id` field
4. Edge Function returns results: `{ created: N, warnings: [...], errors: [...] }`.
5. Changelog records the import action with summary.

### 5.3 Parser

Custom parser built in TypeScript (Edge Function compatible). Existing JS GEDCOM libraries are mostly unmaintained. Core parsing is straightforward:
- Line-based format: `LEVEL TAG [VALUE]`
- INDI records: name, birth, death, sex
- FAM records: HUSB, WIFE, CHIL references

### 5.4 Limitations

- Media/source attachments in GEDCOM are ignored (logged as warnings).
- Non-ASCII character encoding handled via UTF-8 conversion.
- Duplicate detection is not attempted — import creates new records. Merge is deferred.

---

## 6. Diagram / Visualization

### 6.1 Library

**family-chart** by donatso — D3-based, MIT licensed.
- Framework-agnostic (React wrapper available)
- Pan, zoom, touch gestures built in
- Edit APIs (add/remove/update nodes)
- Customizable card templates (HTML or SVG)
- Handles large trees with virtualization

### 6.2 MVP Layouts

1. **Tree layout** — standard hierarchical, ancestors up / descendants down
2. **Fan layout** — radial/circular, centered on a focus person

Layout switching via a toolbar toggle.

### 6.3 Node Cards

Each person node displays:
- Photo (thumbnail, circular)
- Display name
- Birth year – Death year
- Gender indicator (icon or color)
- Quick-action buttons: add parent / add child / add spouse / edit

### 6.4 Interactions

- **Click node** → open detail panel (sidebar or modal)
- **Click add button** → inline form to create related person
- **Pan/zoom** — mouse drag + scroll wheel / touch pinch
- **Center on person** — from search results or person list
- **Animated transitions** — smooth pan when navigating to a person

### 6.5 Performance

- Target: smooth at 600 nodes
- For trees > 600: progressive rendering (render visible viewport + buffer, lazy-load deeper branches)
- family-chart handles this via D3's virtual DOM diffing

---

## 7. Search & Navigation

- **Spotlight search** (Cmd+K / Ctrl+K) — fuzzy search across `display_name` in current tree
- Results show: name, birth year, relationship summary
- Selecting a result centers the diagram on that person with animated transition
- Search powered by Postgres `ILIKE` with trigram index (pg_trgm) for fuzzy matching

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_persons_name_trgm ON persons USING gin(display_name gin_trgm_ops);
```

---

## 8. Collaboration

### 8.1 Roles

| Role | View | Edit persons/relationships | Manage members | Manage billing | Delete tree |
|------|------|---------------------------|----------------|----------------|-------------|
| Admin | ✅ | ✅ | ✅ | ✅ | ✅ |
| Member | ✅ | ✅ | ❌ | ❌ | ❌ |
| Viewer | ✅ | ❌ | ❌ | ❌ | ❌ |

### 8.2 Invitations

- Admin enters email → system creates `tree_members` row with `invited_email`, `accepted_at = NULL`
- System sends invite email (Supabase Auth email or custom)
- Recipient signs up / signs in → matched by email → `accepted_at` set, `user_id` linked

### 8.3 Realtime Collaboration

- Supabase Realtime Broadcast on channel `tree:{tree_id}`
- Events: `person:created`, `person:updated`, `person:deleted`, `relationship:created`, etc.
- Clients subscribe on tree open, update local diagram state on incoming events
- No cursor sharing or operational transform — last-write-wins with optimistic UI
- Conflict case (two users edit same person simultaneously): last save wins, both see the final state via realtime broadcast

---

## 9. Authentication

- **Supabase Auth** — email/password signup + magic link
- OAuth providers (Google, GitHub) — optional, easy to add later
- Password reset via Supabase built-in flow
- Session management via Supabase JS client (auto-refresh tokens)

---

## 10. Photo Storage

- **Supabase Storage** bucket: `person-photos`
- 1 photo per person, max 2MB upload
- Client-side compression before upload (browser canvas resize to max 800px width)
- Storage path: `{tree_id}/{person_id}.jpg`
- RLS on storage: only tree members can read, only admin/member can upload
- Thumbnails: client-side resize on display (CSS), no server-side thumbnail generation in MVP

---

## 11. Billing & Monetization

### 11.1 Rules

- Free tier: unlimited trees, up to 600 persons per tree
- Paid tier: $10/month or $100/year per tree (charged to tree admin)
- Export: $5 per high-res JPEG export (watermarked on free tier)
- Billing is per-tree, not per-user

### 11.2 Enforcement

- When `member_count` reaches 600: UI shows upgrade banner
- At 601: person creation is blocked (RLS policy + client-side check)
- GEDCOM imports that would exceed 600: import up to limit, warn about remaining
- Subscription lapse: tree becomes **view-only** (no edits, no new persons, no imports)
- Data is never deleted due to billing — just locked

### 11.3 Stripe Integration

- Stripe Checkout for subscription creation
- Stripe Customer Portal for subscription management
- Webhook endpoint (Netlify Function) handles:
  - `checkout.session.completed` → set `subscription_status = 'active'`
  - `invoice.paid` → confirm renewal
  - `invoice.payment_failed` → set `subscription_status = 'past_due'`
  - `customer.subscription.deleted` → set `subscription_status = 'canceled'`
- Stripe webhook signature verification in the Netlify Function

---

## 12. Image Export

### 12.1 Approach

High-resolution JPEG export instead of PDF (simpler, no server-side rendering needed).

### 12.2 Flow

1. Client renders the full tree to an off-screen canvas (using family-chart's SVG → canvas conversion)
2. Canvas exported as JPEG at 2x resolution
3. Free tier: platform watermark overlay
4. Paid export ($5): no watermark, triggered via Stripe one-time payment
5. File downloaded directly in browser — no server involved

### 12.3 Limitations

- Very large trees (1000+ nodes) may hit browser memory limits on mobile
- If client-side export fails, fallback to Supabase Edge Function with Puppeteer (deferred)

---

## 13. Timeline / Changelog

- Chronological list of changes, paginated (50 per page)
- Filters: by person, by action type, by actor, by date range
- Each entry: actor name, timestamp, action, affected entity, change details
- Changelog populated via Postgres trigger on persons/relationships INSERT/UPDATE/DELETE
- Trigger writes to `changelog` table using the service role (bypasses RLS)

---

## 14. Frontend Structure

```
src/
├── main.tsx
├── App.tsx
├── routes/
│   ├── auth/          # Login, signup, reset
│   ├── dashboard/     # Tree list, create tree
│   ├── tree/          # Tree view (diagram + sidebar)
│   └── settings/      # Profile, billing
├── components/
│   ├── ui/            # shadcn/ui components
│   ├── diagram/       # family-chart wrapper, node cards
│   ├── forms/         # Person form, relationship form
│   ├── search/        # Spotlight search
│   └── timeline/      # Changelog viewer
├── lib/
│   ├── supabase.ts    # Supabase client init
│   ├── gedcom/        # GEDCOM parser (shared with Edge Function)
│   ├── stripe.ts      # Stripe helpers
│   └── utils.ts
├── hooks/
│   ├── useTree.ts     # Tree data fetching + realtime
│   ├── usePersons.ts  # CRUD for persons
│   └── useAuth.ts     # Auth state
└── types/
    └── index.ts       # TypeScript types matching DB schema
```

---

## 15. MVP Scope (Phase 1)

### In scope
- [ ] Auth (email/password signup, login, logout, password reset)
- [ ] Create/delete tree
- [ ] Add/edit/delete persons with basic fields
- [ ] Add/edit/delete relationships (parent_child, partner)
- [ ] Interactive diagram (tree layout + fan layout)
- [ ] Pan/zoom/touch gestures
- [ ] Spotlight search with navigate-to-person
- [ ] GEDCOM 5.5.1 import
- [ ] Role-based collaboration (admin/member/viewer)
- [ ] Email invitations
- [ ] Realtime sync (last-write-wins)
- [ ] Timeline/changelog
- [ ] Photo upload (1 per person)
- [ ] Stripe subscription (600+ member threshold)
- [ ] JPEG export (watermarked free / paid clean)
- [ ] Mobile responsive

### Out of scope (Phase 2+)
- GEDCOM export
- GEDCOM 7.0 support
- Public trees / share links
- Merge duplicates
- Smart hints (missing parents, incomplete data)
- Onboarding wizard
- Comments/notes per person (collaborative)
- Version restore from changelog
- Shareable person card links
- OAuth providers (Google, GitHub)
- Native mobile app
- Print-friendly poster mode

---

## 16. Milestones

| # | Milestone | Key deliverables |
|---|-----------|-----------------|
| 1 | **Foundation** | Repo scaffold, Supabase schema + RLS, auth flow, basic UI shell |
| 2 | **Core Tree** | Person CRUD, relationship CRUD, diagram (tree layout), node cards |
| 3 | **Navigation** | Fan layout, spotlight search, center-on-person, pan/zoom polish |
| 4 | **Import** | GEDCOM 5.5.1 parser, import flow, error reporting |
| 5 | **Collaboration** | Invitations, roles, realtime sync, timeline/changelog |
| 6 | **Monetization** | Stripe integration, 600-member gate, paid JPEG export |
| 7 | **Polish** | Mobile responsiveness, performance tuning, onboarding UX, deploy to Netlify |

---

## 17. Decisions Log

| Decision | Choice | Reasoning |
|----------|--------|-----------|
| Frontend framework | React 18 + Vite | family-chart has React support; Vite is fastest DX |
| CSS framework | Tailwind v4 + shadcn/ui | Utility-first + accessible primitives |
| Diagram library | family-chart (D3) | Purpose-built for family trees, MIT, active development |
| Persons scope | Tree-scoped | Simpler data model, no cross-tree integrity issues |
| Relationship model | 2 types + subtypes | parent_child (biological/adoptive) + partner (married/divorced/partner) |
| GEDCOM version | 5.5.1 only | De facto standard, 95%+ of real files |
| GEDCOM export | Deferred | Import-only for MVP to test relationship model |
| Heavy compute | Supabase Edge Functions | No timeout limitations, runs close to DB |
| Export format | JPEG (not PDF) | Client-side rendering, simpler, cheaper |
| Realtime collab | Last-write-wins | Supabase Realtime broadcast is straightforward; OT/CRDT is overkill |
| Subscription lapse | View-only (no data deletion) | User-friendly, no data loss anxiety |
| Photo storage | 1 per person, compressed client-side | Simple, cheap, good enough for MVP |
| Hosting | Netlify (SPA) | Simple static deploy, Netlify Functions for Stripe webhook only |

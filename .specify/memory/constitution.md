<!--
  Sync Impact Report
  ==================
  Version change: [template] → 1.0.0 (initial ratification)
  Modified principles: N/A (initial creation)
  Added sections:
    - Core Principles: I. AI-First Content Generation, II. Map-Centric Visualization,
      III. Conversational Preference Elicitation, IV. Graceful Degradation, V. MVP-First (YAGNI)
    - Technical Constraints
    - Development Workflow (Vibe Coding)
    - Governance
  Removed sections: None
  Templates requiring updates:
    ✅ .specify/templates/plan-template.md — "Constitution Check" gate dynamically consumes
      constitution principles; no update required.
    ✅ .specify/templates/spec-template.md — user scenarios + requirements structure
      compatible; no update required.
    ✅ .specify/templates/tasks-template.md — phase structure compatible with Vibe Coding
      workflow; no update required.
    ✅ .specify/templates/checklist-template.md — generic template; no update required.
  Follow-up TODOs: None
-->

# TripWeaver (旅游攻略Agent) Constitution

## Core Principles

### I. AI-First Content Generation

All itinerary content MUST be generated via AI (Claude API through Anthropic SDK), never
hardcoded or templated. The AI is the engine that produces personalized travel plans.

- Structured JSON output is MANDATORY. The response schema MUST include city, days,
  stops with coordinates, visit durations, reasons, transport, and tips.
- Prompt engineering is a first-class development concern. Prompts MUST combine system
  role, city knowledge, user preferences, and explicit output format constraints.
- Backend MUST implement JSON extraction with regex fallback for malformed AI responses.
- AI failures MUST surface a friendly error message with retry capability, never a raw
  error or blank screen.

**Rationale**: The core value proposition is dynamic, personalized itinerary generation.
Static content or rigid templates would negate the product's differentiation.

### II. Map-Centric Visualization

Every generated itinerary MUST be rendered as an interactive map with location markers,
route lines, and day-by-day visual differentiation.

- Map MUST support zoom, pan, and click-to-view-details interactions.
- Different days MUST use distinct colors for route lines.
- Location markers MUST differentiate stop types (attraction, restaurant, etc.) by icon
  or color.
- Map MUST be mobile-responsive with smooth loading.
- Map loading failure MUST fall back to a static image (via Mapbox Static Images API or
  equivalent), never an empty container.

**Rationale**: The "一图一表" (one map + one table) experience is the primary
differentiator from static travel guides. The map makes spatial relationships and route
logic immediately visible.

### III. Conversational Preference Elicitation

User preferences MUST be collected through multi-turn dialogue, not complex multi-field
forms.

- Initial inputs: destination city, travel days, interest tags (food, history, nature,
  shopping, family, nightlife), and pace level.
- System MUST ask 1–2 follow-up questions to refine ambiguous or incomplete preferences
  before generating results.
- Users MUST be able to achieve a satisfactory itinerary within 3 interaction rounds.
- Preference changes MUST trigger itinerary regeneration without losing context.

**Rationale**: Travel planning is inherently conversational — users discover what they
want through dialogue. A form-heavy approach would miss nuanced preferences and reduce
engagement.

### IV. Graceful Degradation

The system MUST handle failures at every layer with explicit fallback behavior. No error
path may result in a crash, blank screen, or frozen UI.

- **AI layer**: Non-JSON output → regex extraction → if still invalid, friendly error
  with "try again" button. Timeout threshold MUST be set (max 15s for AI call).
- **Map layer**: Mapbox/Gaode API unavailable → static map image fallback → if also
  unavailable, show a text-based location list with distances.
- **Traffic layer**: Real-time traffic data unavailable → show AI-generated text
  transport suggestions only.
- **Geocoding layer**: Coordinate lookup failure → accept AI-provided coordinates with
  a visual confidence indicator; allow manual correction.

**Rationale**: The system depends on multiple external services (AI API, map API, traffic
API). Any can fail independently. Users on slow connections or in regions with API
restrictions must still receive usable results.

### V. MVP-First (YAGNI)

Start with the minimal end-to-end experience and validate with real users before adding
capability. Features not in the critical path MUST be deferred.

- **V1 MUST include**: preference input → AI generation → interactive map + text
  itinerary → regenerate with modified preferences.
- **V1 explicitly EXCLUDES**: user accounts/login, itinerary history/saving, real-time
  traffic congestion data, multi-language support (i18n), hotel recommendations, social
  sharing, offline mode.
- Every proposed feature beyond V1 MUST be justified with user evidence, not speculation.
- Simplicity in architecture and code is a virtue — complex abstractions require explicit
  justification in plan.md Complexity Tracking.

**Rationale**: The MVP scope defined in the feasibility analysis is sufficient to prove
core value. Premature feature investment risks building things users don't actually need.

## Technical Constraints

These constraints are binding on all implementation decisions unless amended through the
governance process.

- **Frontend**: Next.js (App Router) + React + TailwindCSS. Map library: MapLibre GL JS
  or Leaflet (decision to be finalized in plan.md research phase).
- **AI Service**: Claude API via Anthropic SDK. API key MUST be server-side only (never
  exposed to client).
- **Maps & Geocoding**: Mapbox API or Gaode Maps API (Chinese market support).
  Geocoding endpoint for coordinate resolution.
- **Deployment**: Vercel for frontend hosting; optional Vercel Edge Functions for AI API
  proxying.
- **Data Storage**: MVP phase uses in-memory state or browser LocalStorage only.
  Serverless-compatible storage (Supabase, Upstash) considered for post-MVP.
- **Performance**: First itinerary generation MUST complete within 10 seconds (including
  AI API round trip). Map MUST reach interactive state within 3 seconds on 4G mobile.
- **Responsiveness**: All views MUST be functional on mobile (375px width) and desktop
  (1440px width).
- **API Design**: Single primary endpoint `POST /api/generate-itinerary` accepting
  `{ city, days, preferences[], pace }` and returning the itinerary JSON schema.
  Optional `GET /api/geocode?place=...` for coordinate resolution.

## Development Workflow (Vibe Coding)

This project uses Claude-assisted rapid prototyping ("Vibe Coding") as its primary
development methodology.

- **Rapid Scaffolding**: Use Claude to generate Next.js project scaffolding, component
  shells, and API route stubs from natural language descriptions.
- **Prompt Engineering Pipeline**: System prompt → city context → user preferences →
  output format constraints → structured JSON. Prompts are iteratively tuned based on
  output quality for representative cities (Hangzhou, Beijing, Chengdu).
- **Iterative Debugging**: Map rendering, route line drawing, and JSON parsing are
  debugged in tight Claude-assisted loops.
- **Integration Flow**: Frontend ↔ API Route ↔ Claude API ↔ Parse JSON → Render.
  Wire end-to-end before polishing any single component.
- **Quality Gates**: Before marking any feature complete, test with at least 2 typical
  Chinese tourist cities. Verify map renders correctly with day-colored routes and
  clickable markers. Verify AI output parses as valid JSON on first attempt (retry rate
  < 20%).
- **Code Review**: All Claude-generated code MUST be reviewed by a human before merge.
  Pay special attention to: hardcoded API keys, client-side secret exposure, JSON parse
  error handling, mobile layout breakage.

## Governance

This constitution is the highest authority for the TripWeaver project. It supersedes all
other development practices, conventions, and ad-hoc decisions.

- **Amendment Procedure**: Proposed changes MUST be documented with rationale, discussed
  with project stakeholders, and approved before taking effect. The constitution version
  MUST be incremented per semantic versioning rules (MAJOR for principle removal/
  redefinition, MINOR for new principles/sections, PATCH for clarifications).
- **Compliance Review**: All implementation plans (plan.md) MUST include a Constitution
  Check gate verifying alignment with each core principle. Feature specifications
  (spec.md) MUST reference applicable principles in their Requirements section.
- **Complexity Justification**: Any architecture or dependency that adds complexity
  beyond the MVP-First principle MUST be logged in plan.md Complexity Tracking with a
  clear explanation of why a simpler alternative was rejected.
- **Runtime Guidance**: CLAUDE.md provides agent-specific development instructions and
  lives alongside this constitution. In case of conflict, the constitution takes
  precedence.

**Version**: 1.0.0 | **Ratified**: 2026-06-16 | **Last Amended**: 2026-06-16

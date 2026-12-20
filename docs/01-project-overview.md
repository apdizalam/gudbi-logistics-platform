# 01 · Project Overview

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

**Official business model.** GUDBI is a multi-tenant delivery management and real-time tracking platform for businesses, not a marketplace. A business receives an order outside GUDBI; a Company Admin or authorized Staff creates the delivery; the company assigns a driver; the driver accepts and collects; the recipient is notified, tracks live, and confirms receipt with a delivery PIN; the company receives the confirmation. Customers do not create deliveries. Web: one Next.js app for landing, login, registration, Company and Super Admin areas and the mobile download page. AI: exactly two features (Smart Address Assistant, AI Delivery Creation Agent). Hosting target: zero monthly cost. Where this page says otherwise, this update wins; see [06 MVP Scope](06-mvp-scope.md), [17 Security Requirements](17-security-requirements.md) and [18 Cost Planning](18-cost-planning.md).

> 🚚 **GAARSI — Smart Logistics & Delivery Platform.** Smart Deliveries. Real-Time Tracking.

## Identity

| Item                 | Value                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| Project name         | GAARSI                                                                                                  |
| Product name         | GAARSI — Smart Logistics & Delivery Platform                                                            |
| Tagline              | Smart Deliveries. Real-Time Tracking.                                                                   |
| Marketing headline   | Your Delivery, Always in Motion.                                                                        |
| Initial geography    | Borama, Somaliland                                                                                      |
| Project type         | Software engineering portfolio project                                                                  |
| Repository (planned) | [github.com/apdizalam/gaarsi-logistics-platform](http://github.com/apdizalam/gaarsi-logistics-platform) |
| Started              | 2026-12-14                                                                                              |

## Category

- Logistics technology
- Parcel delivery management
- Real-time GPS tracking
- AI-powered delivery assistance
- Multi-company logistics management

## Purpose

Build a modern logistics platform where customers request deliveries, drivers manage their assignments, and logistics companies run their operations digitally. GAARSI serves two kinds of company:

1. **Companies with their own systems** that want to connect to GAARSI through an integration layer (API keys and webhooks) without replacing what they use.
2. **Companies without software** that use GAARSI's built-in Company Management Dashboard as their operations system.

## Platform components

| Component                            | Users                           | Technology                              |
| ------------------------------------ | ------------------------------- | --------------------------------------- |
| Mobile app (one app, two roles)      | Customer, Driver                | Flutter, Dart                           |
| Company Management Dashboard         | Company Admin, authorized staff | Next.js, TypeScript, Tailwind           |
| Super Admin Dashboard (separate app) | Platform Super Admin            | Next.js, TypeScript, Tailwind           |
| Backend API + realtime               | All clients                     | Node.js, Express, TypeScript, Socket.IO |
| Database                             | Backend only                    | PostgreSQL + PostGIS                    |
| AI service (optional)                | Customers, via backend          | Gemini API, backend-mediated            |

## Guiding principles

1. **Functionality and code quality first.** This is a portfolio project, so architecture, tests and documentation matter as much as features.
2. **The backend is the authority.** Identity, company membership, role and resource ownership are checked on the server for every request and socket event. Client-sent company IDs are never trusted.
3. **Privacy by default.** GPS is shared only during an active, assigned delivery.
4. **AI is optional and honest.** The platform works fully without AI. The AI never invents statuses, locations or amounts; it only reports verified backend data.
5. **Free-first.** No paid service without approval. Current free limits are checked before each service is adopted.
6. **Verified progress.** A task is Done only when its acceptance criteria are met and its tests pass, with the evidence recorded.

## Documentation map

01 Project Overview · 02 Brand Identity & Design System · 03 Problem Statement · 04 Proposed Solution · 05 Product Requirements Document · 06 MVP Scope · 07 Modules & Features · 08 Technology Stack · 09 System Architecture · 10 User Flows · 11 Database Design · 12 API Documentation Plan · 13 Development Phases · 14 Testing & Quality Assurance · 15 Deployment Plan · 16 Future Enhancements

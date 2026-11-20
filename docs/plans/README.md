# Feature Plans (`docs/plans/`)

This directory contains high-level feature plans, epic breakdowns, and delivery forecasts.

## Purpose of Feature Planning
Before diving into technical shaping or writing code, complex features must be evaluated as a whole:
1. **Scope Boundaries**: Defining what belongs in this feature and what is explicitly deferred.
2. **Prerequisite Discovery**: Identifying whether new Architecture Decisions (ADRs) or Domain Decisions (DDRs) are needed *before* implementation starts.
3. **Vertical Slicing**: Breaking the feature down into a sequence of small, independently verifiable tasks sized for autonomous agent execution.
4. **Forecasting**: Providing T-shirt sizing (`S` / `M` / `L`) and dependency graphs to anticipate implementation effort and review bottlenecks.

## Planning Lifecycle
1. **Planning (`/skill:plan-feature` or `/plan-feature`)**: Produce a plan using [PLAN-TEMPLATE.md](./PLAN-TEMPLATE.md).
2. **Review & Approval**: The team/developer reviews the plan and confirms the proposed slices and prerequisites.
3. **Ticket Shaping (`/skill:shape-ticket` or `/shape-ticket`)**: Each slice is individually shaped into a `docs/tickets/TICKET-*.md` document.

## Plans Index
- [Template: PLAN-TEMPLATE.md](./PLAN-TEMPLATE.md)

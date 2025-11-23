# SocialFlow - Multi-Tenant Social Media Management SaaS

## Overview

SocialFlow is a comprehensive multi-tenant social media management SaaS platform built as a full-stack web application. It integrates with the Ayrshare API to provide unified social media posting, scheduling, and management across 13+ social platforms including Facebook, Instagram, X (Twitter), LinkedIn, TikTok, and more. The platform now supports full organizational structure with subscription-based billing, role-based access control, and enterprise-grade multi-tenancy.

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript
- **Build Tool**: Vite for fast development and optimized builds
- **UI Framework**: shadcn/ui components built on Radix UI primitives
- **Styling**: Tailwind CSS with custom design system
- **Routing**: Wouter for lightweight client-side routing
- **State Management**: TanStack Query (React Query) for server state management
- **Form Handling**: React Hook Form with Zod validation

### Backend Architecture
- **Runtime**: Node.js with Express.js REST API
- **Language**: TypeScript with ES modules
- **Database**: PostgreSQL with Drizzle ORM
- **Database Provider**: Neon Database (serverless PostgreSQL)
- **External Integration**: Ayrshare API for social media operations
- **Session Management**: Connect-pg-simple for PostgreSQL session storage

### Monorepo Structure
```
├── client/          # React frontend application
├── server/          # Express.js backend API
├── shared/          # Shared TypeScript schemas and types
├── migrations/      # Database migration files
└── attached_assets/ # Documentation and static assets
```

## Key Components

### Database Schema (shared/schema.ts)
**Core User & Organization Tables:**
- **Users**: User authentication with organizational context
- **Organizations**: Multi-tenant organizational structure with subscription tiers
- **Organization Users**: Role-based membership management (Owner, Admin, Manager, Member)
- **Subscriptions**: Stripe-powered subscription management with usage tracking

**Social Media Management Tables:**
- **Social Accounts**: Platform accounts scoped to organizations
- **Posts**: Content posts with organizational isolation
- **Messages**: Direct messages from social platforms
- **Comments**: Social media post comments and engagement
- **Analytics**: Performance metrics and engagement data
- **Post History**: Comprehensive post tracking and audit logs

**Multi-Tenant Infrastructure:**
- **Usage Tracking**: Monitor subscription limits and feature usage
- **Billing Events**: Stripe webhook integration and payment history
- **Roles & Permissions**: Granular access control system

### API Integration Layer
- **Ayrshare Service**: Centralized integration with Ayrshare REST API
- **Platform Support**: 13 social networks with unified interface
- **Content Publishing**: Multi-platform posting with media support
- **Scheduling**: Time-based post scheduling and automation
- **Analytics**: Engagement metrics and performance tracking

### User Interface Components
- **Dashboard**: Overview of metrics, recent activity, and key statistics
- **Content Calendar**: Visual scheduling interface for planned posts
- **Upload Interface**: Multi-platform content creation and publishing
- **Message Management**: Unified inbox for social media messages
- **Comment Management**: Centralized comment moderation and response

## Data Flow

1. **Content Creation**: Users create posts through the Upload page with platform selection
2. **API Processing**: Frontend sends post data to Express API
3. **Ayrshare Integration**: Backend processes content through Ayrshare API
4. **Database Storage**: Post metadata and status stored in PostgreSQL
5. **Real-time Updates**: TanStack Query manages cache invalidation and UI updates
6. **Analytics Collection**: Engagement metrics retrieved and stored for reporting

## External Dependencies

### Core Dependencies
- **@neondatabase/serverless**: Serverless PostgreSQL database driver
- **drizzle-orm**: Type-safe database ORM with schema validation
- **@tanstack/react-query**: Server state management and caching
- **@radix-ui/***: Accessible UI component primitives
- **tailwindcss**: Utility-first CSS framework
- **zod**: Runtime type validation and schema definition

### Development Tools
- **vite**: Fast build tool with HMR support
- **tsx**: TypeScript execution for development
- **esbuild**: Fast JavaScript bundler for production
- **@replit/vite-plugin-***: Replit-specific development enhancements

### API Integration
- **Ayrshare API**: Third-party service for social media management
- **Environment Variables**: AYRSHARE_API_KEY for authentication

## Deployment Strategy

### Development Environment
- **Hot Module Replacement**: Vite dev server with instant updates
- **TypeScript Compilation**: Real-time type checking and validation
- **Database Migrations**: Drizzle-kit for schema management
- **Environment Configuration**: Separate development and production settings

### Production Build
- **Frontend**: Vite build output to `dist/public`
- **Backend**: esbuild compilation to `dist/index.js`
- **Database**: PostgreSQL with connection pooling
- **Static Assets**: Served through Express static middleware

### Database Management
- **Schema Migrations**: Version-controlled database schema changes
- **Connection Management**: Pooled connections through Neon serverless
- **Data Validation**: Zod schemas for runtime type safety

## Changelog
- June 30, 2025. Initial setup
- January 22, 2025. Successfully migrated from Replit Agent to standard Replit environment. Updated database connection from Neon to PostgreSQL, fixed authentication middleware, resolved TypeScript errors, and configured Ayrshare API integration.
- July 22, 2025. Fixed OAuth flow and social account connection system. Resolved Ayrshare API endpoint issues, corrected response parsing to handle displayNames array format, and successfully connected Instagram, Facebook, and LinkedIn accounts through proper OAuth authentication.
- July 24, 2025. **Major Architecture Upgrade**: Transformed from single-user application to full multi-tenant SaaS platform. Added comprehensive organizational structure with role-based access control, Stripe subscription billing system, usage tracking, and enterprise-grade data isolation. Implemented three-tier pricing model (Starter/Free, Professional/$29, Enterprise/$99) with feature-based limitations and team collaboration capabilities.

## User Preferences

Preferred communication style: Simple, everyday language.
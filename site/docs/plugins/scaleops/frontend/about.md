# ScaleOps Frontend Plugin

[![npm latest version](https://img.shields.io/npm/v/@terasky/backstage-plugin-scaleops-frontend/latest.svg)](https://www.npmjs.com/package/@terasky/backstage-plugin-scaleops-frontend) ![NPM Downloads](https://img.shields.io/npm/dy/@terasky/backstage-plugin-scaleops-frontend)

## Overview

The ScaleOps frontend plugin provides a comprehensive UI for viewing and analyzing cost optimization data from ScaleOps within your Backstage instance. It works with the ScaleOps backend plugin to display resource utilization, track potential savings, and access detailed cost analysis directly from your service catalog.

## Features

### Cost Optimization Dashboard
- Potential savings analysis
- Realized savings tracking
- Resource utilization metrics
- Cost breakdown views
- Multi-cluster visibility

### Resource Monitoring
- Resource usage tracking
- CPU and memory recommendations
- Optimization suggestions
- Performance metrics
- Workload details

### Integration Features
- ScaleOps dashboard links (when enabled)
- Automatic data fetching via backend plugin
- Multi-cluster support
- Real-time data updates
- Network usage analysis (when available)

## Components

### ScaleOps Dashboard (entity content)
The main entity tab (`entity-content:scaleops/scaleops.dashboard`, title "ScaleOps Dashboard", path `/scaleops`) displays comprehensive workload data including:
- Cost optimization metrics
- Resource recommendations
- Savings analysis
- Workload configuration
- Policy information

### ScaleOps Card (entity card)
A summary card for the entity overview page (`entity-card:scaleops/scaleops.overview`).

Both extensions are added automatically when the plugin is installed, and only appear for entities with the `backstage.io/kubernetes-label-selector` annotation:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import scaleopsPlugin from '@terasky/backstage-plugin-scaleops-frontend';

export default createApp({
  features: [
    // ... other features
    scaleopsPlugin,
  ],
});
```

The plugin supports the new frontend system only; the legacy frontend system is no longer supported (breaking change).

## Technical Details

### Integration Points
- ScaleOps Backend Plugin (required)
- Entity catalog
- Backstage identity API

### Authentication
Authentication is handled entirely by the backend plugin - no frontend configuration needed.

### Data Flow
Frontend → Backend API (`/api/scaleops/api/*`) → ScaleOps Instance

## Use Cases

### Cost Optimization
1. Monitor resource costs per component
2. Identify savings opportunities
3. Track optimization progress
4. Analyze spending patterns

### Resource Management
1. View current vs recommended resources
2. Monitor over/under-provisioning
3. Track automation status
4. Plan capacity adjustments

### Team Collaboration
1. Share cost insights across teams
2. Track team-level improvements
3. Document optimization decisions
4. Monitor component health

## Prerequisites

**Required:**
- ScaleOps Backend Plugin must be installed and configured
- Entities must have `backstage.io/kubernetes-label-selector` annotation

## Screenshots

### Dashboard Overview
![ScaleOps Overview](../../../images/scaleops01.png)
*Main dashboard showing workload details and cost optimization opportunities*

### Detailed Analysis
![ScaleOps Details](../../../images/scaleops02.png)
*Detailed view of resource configuration and recommendations*

For installation and configuration details, refer to the [Installation Guide](./install.md) and [Configuration Guide](./configure.md).

# Kubernetes Resources Frontend Plugin

[![npm latest version](https://img.shields.io/npm/v/@terasky/backstage-plugin-kubernetes-resources-frontend/latest.svg)](https://www.npmjs.com/package/@terasky/backstage-plugin-kubernetes-resources-frontend) ![NPM Downloads](https://img.shields.io/npm/dy/@terasky/backstage-plugin-kubernetes-resources-frontend)

## Overview

The Kubernetes Resources frontend plugin provides a rich user interface for visualizing and managing Kubernetes resources within Backstage. It offers both graph and table views of resources, along with detailed information about resource configurations and events.

## Features

### Resource Graph View
- Interactive dependency visualization
- Resource relationship mapping
- Zoom and pan controls
- Resource filtering
- Click-through navigation

### Resource Details
- YAML manifest viewer
- Resource events timeline
- Configuration download
- Copy to clipboard
- Resource metadata display

### Table View
- Resource listing
- Sorting and filtering
- Status indicators
- Quick actions
- Bulk operations

### Permission Integration
- Role-based access control
- Resource-level permissions
- Secret handling
- Event visibility control
- YAML access management

## Entity content tabs

The plugin adds two tabs, grouped under **Kubernetes**, to entities that carry the Kubernetes resource annotations (see `isKubernetesResourcesAvailable`):

| Extension ID | Tab | Path |
|---|---|---|
| `entity-content:kubernetes-resources/kubernetes-resources.content` | Resource Table: resources, filtering, details, YAML and events | `/kubernetes-resources` |
| `entity-content:kubernetes-resources/kubernetes-resources.graph` | Resource Graph: dependency graph with zoom, pan and resource details on click | `/kubernetes-resources-graph` |

## Technical Details

### Integration Points
- Kubernetes backend service
- Permission framework
- Entity catalog
- Proxy configuration

### Required Annotations
```yaml
annotations:
  terasky.backstage.io/kubernetes-resource-name: 'resource-name'
  terasky.backstage.io/kubernetes-resource-kind: 'ResourceKind'
  terasky.backstage.io/kubernetes-resource-api-version: 'group/version'
  terasky.backstage.io/kubernetes-resource-namespace: 'namespace' # Optional
  backstage.io/managed-by-origin-location: 'cluster-name'
```

### Permission Framework
The plugin integrates with Backstage's permission framework to control:  
- Resource visibility  
- YAML access  
- Event viewing  
- Secret management  
- Graph access  

## User Experience

### Resource Discovery
1. Navigate to resource page
2. Filter and search resources
3. View resource details
4. Explore dependencies

### Graph Navigation
1. Open graph view
2. Explore resource relationships
3. Click resources for details
4. View related events

### Resource Management
1. View resource YAML
2. Monitor resource events
3. Download configurations
4. Track dependencies

## Installation

See the [installation guide](./install.md). The plugin supports only the new frontend system.

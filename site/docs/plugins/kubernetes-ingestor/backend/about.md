# Kubernetes Ingestor Backend Plugin

[![npm latest version](https://img.shields.io/npm/v/@terasky/backstage-plugin-kubernetes-ingestor/latest.svg)](https://www.npmjs.com/package/@terasky/backstage-plugin-kubernetes-ingestor) ![NPM Downloads](https://img.shields.io/npm/dy/@terasky/backstage-plugin-kubernetes-ingestor)

## Overview

The Kubernetes Ingestor backend plugin is a catalog entity provider that automatically creates and maintains Backstage catalog entities from Kubernetes resources. It supports standard workloads, custom resources, and provides deep integration with Crossplane for managing cloud infrastructure.

## Features

### Resource Discovery
- Automatic workload detection
- Custom resource type support
- Namespace filtering
- Selective ingestion
- Multi-cluster support

### Crossplane Integration
- Claim resource ingestion (v1)
- XR resource ingestion (v2)
- XRD template generation
- API entity creation
- Relationship tracking

### Template Generation
- XRD-based templates
- Multiple publishing targets
- Git integration
- YAML download option
- Customizable outputs

### Entity Management
- Delta-based periodic sync — scheduled runs apply diffs; a single full mutation runs only when the ref cache has no previous state (or an earlier full sync is still pending) and every cluster was read
- Event-driven incremental mutations for real-time catalog updates
- CacheService-backed state survives restarts and is shared across replicas
- Orphan grace period prevents premature entity deletion when clusters are temporarily unavailable
- Relationship mapping
- System organization
- Metadata handling
- Annotation processing
- Flexible entity types (Component or Resource)
- API-only ingestion mode

## Components

### Entity Provider
The core component that:
- Discovers resources per cluster in parallel
- Creates entities
- Maintains relationships
- Updates catalog via delta mutations backed by the Backstage CacheService

### Template Generator
Generates software templates for:  
- Crossplane XRDs  
- Custom resources  
- Resource creation  
- Configuration management  
- YAML download links (base64-encoded for browser compatibility)  

### API Manager
Handles API-related tasks:  
- API entity creation (CRD-type or OpenAPI-type)
- Relationship tracking  
- Version management  
- Documentation links
- Schema extraction and processing

## Technical Details

### Resource Processing
The plugin processes resources through:
1. Discovery phase — `getClusters()` returns active clusters each run
2. Per-cluster parallel fetch — `fetchForCluster()` fetches and enriches resources for one cluster
3. Filtering phase — exclusion annotations, namespace exclusions, annotated-only mode
4. Entity creation and relationship mapping
5. Delta mutation — `added`/`removed` diff against `CacheService`-backed per-cluster entity-ref sets

### Delta/Incremental Mutations

#### Periodic delta sync
Scheduled runs use `type: delta` mutations. The plugin reads the previous entity-ref set for each cluster from the Backstage `CacheService`, re-emits every current entity (the catalog skips unchanged ones, so changes to existing resources are picked up) and removes refs that are gone. The cache persists across restarts and is shared across replicas when a shared cache backend (Redis/Memcached) is configured.

When the ref cache has no previous state (for example after a restart with the default in-memory cache), deltas cannot know what was deleted while the backend was down. The plugin then applies one `type: full` mutation, but only once every cluster, and every XRD, CRD and KRO RGD read the run depends on, was read successfully, or answered a 403 that has been accepted after its grace period (see below). Until then the full sync stays pending, and it is retried on later runs even after the cache has warmed up. A failed read, or a 403 still within its grace period (see below), never removes entities. Caches written by earlier versions have no record of a completed full sync, so the first run after upgrading also counts as cold and prunes entities left behind by deletions that earlier versions missed.

#### Orphan protection
Clusters that disappear from `getClusters()` accumulate a miss counter in the cache. Their entities are only removed from the catalog after `orphanProtection.gracePeriodRuns` consecutive absences (default: 3). This prevents spurious deletions when a dynamic cluster provider takes time to register all clusters on startup or during rolling restarts.

The same grace period applies to permission errors on these reads:

- XRDs and generic CRDs (templates, APIs and the composite kinds used for workloads)
- the CRD mapping used to translate Crossplane claims, when Crossplane is enabled
- KRO RGDs, both for RGD templates and APIs and for KRO instance ingestion (`kro.instances.ingestAllInstances`)

A cluster that answers 403 to one of them counts as unread (nothing it held is removed, and no full sync runs) until it has done so for `gracePeriodRuns` consecutive runs. Each read keeps its own count, and a run in which the cluster was not read, or was read without a 403, starts the count again. On the run that reaches `gracePeriodRuns` (the third, by default) the 403 is accepted as the real state, a warning is logged, and that same run treats the cluster as having nothing: entities the plugin recorded for it are removed, and a pending full sync can go ahead, which also removes that cluster's entities ingested before a restart. The XRD and RGD template providers run that full sync even when every cluster has nothing left to offer, so templates and APIs ingested before a restart are removed too.

XRs and KRO instances are classified by their kind, using the kinds listed by the XRD and RGD reads. While one of those reads misses a cluster, a resource whose kind is missing from it is skipped, by scheduled runs and by event-driven updates alike, rather than ingested as a plain workload. Within the grace period its entity is kept, and nothing on that cluster is removed. Once the 403 is accepted, the skipped resource no longer holds back removals or the full sync, so its entity is removed until a complete read lists its kind again. A 404 listing KRO RGDs means KRO is not installed in that cluster and is never treated as a failure; any other error marks the cluster as failed for that run.

#### Event-driven delta updates
The entity provider also supports real-time incremental updates via the `deltaUpdate` method, allowing individual resources to be added, updated, or removed from the catalog without waiting for the next scheduled cycle. This is useful for event-driven architectures where a Kubernetes controller or webhook can push change events to the plugin.

Key behaviors:
- **Upserts**: The resource is fetched from the cluster and translated into catalog entities, which are then added or updated via a delta mutation.
- **Deletes**: When a resource is deleted, only the resource-specific entities (Component/Resource, API) are removed. Shared System entities are preserved to avoid affecting other resources in the same namespace/system.
- **Explicit entity names**: Delete events can include an `entityNames` array with exact entity refs (e.g., `"Component:default/my-app"`) to avoid mismatches when annotation-based naming was used.
- **Prerequisite**: Event-driven delta updates require the initial periodic sync to have completed so that internal caches (CRD mappings, Crossplane lookups, KRO lookups) are populated.

### Mapping Models
Supports various mapping models:  
- Namespace mapping  
- Name mapping  
- Title mapping  
- System mapping  
- Reference mapping  

### Task Runners
Configurable task runners for:  
- Resource discovery  
- Template generation  
- API updates  
- Relationship maintenance  

## Integration Points

### Kubernetes Integration
- Cluster access
- Resource watching
- Event handling
- State management

### Crossplane Integration
- XRD processing
- Claim handling
- API generation
- Template creation

### Git Integration
- Repository access
- PR creation
- Branch management
- File handling

## Use Cases

### Standard Workload Management
1. Discover workloads
2. Create components
3. Map relationships
4. Maintain metadata

### Crossplane Resource Management
1. Process XRDs
2. Generate templates
3. Create API entities
4. Track relationships

### Custom Resource Management
1. Define custom types
2. Configure ingestion
3. Process resources
4. Create entities

## Example Workflows

### Workload Discovery
```yaml
kubernetesIngestor:
  components:
    enabled: true
    taskRunner:
      frequency: 10
      timeout: 600
    excludedNamespaces:
      - kube-system
    customWorkloadTypes:
      - group: pkg.crossplane.io
        apiVersion: v1
        plural: providers
```

### Template Generation
```yaml
kubernetesIngestor:
  crossplane:
    xrds:
      publishPhase:
        allowedTargets: ['github.com', 'gitlab.com']
        target: github
        git:
          repoUrl: github.com?owner=org&repo=templates
          targetBranch: main
        allowRepoSelection: true
```

### Download Link Encoding

Generated templates include "Download YAML Manifest" links that use **base64 encoding** (e.g., `data:application/yaml;base64,...`). This encoding format:
- Ensures reliable downloads across all browsers
- Follows W3C standards for data URIs
- Preserves YAML formatting and newlines
- Provides smaller file sizes compared to URL encoding

For installation and configuration details, refer to the [Installation Guide](./install.md) and [Configuration Guide](./configure.md).

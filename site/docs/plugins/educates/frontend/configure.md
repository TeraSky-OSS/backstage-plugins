# Configuring the Educates Frontend Plugin

This guide covers the configuration options available for the Educates frontend plugin.

## Frontend System

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. It provides these extensions, which you can disable or reconfigure under `app.extensions` in `app-config.yaml`:

| Extension ID | Purpose |
|---|---|
| `page:educates` | The Educates Workshops page at `/educates` |
| `plugin-header-action:educates` | Links to the Educates homepage, docs, hub and GitHub in the page header |
| `api:educates/educatesApi` | API client for the Educates backend |

For example, to serve the page at a different path:

```yaml
app:
  extensions:
    - page:educates:
        config:
          path: /workshops
```

## Configuration File

The frontend plugin relies on the backend configuration. 

## Available Permissions

Configure these permissions to control access to plugin features:

1. `educates.workshops.view`
    - Required to view the workshops catalog
    - Controls access to workshop details

2. `educates.workshop-sessions.create`
    - Required to launch workshop sessions
    - Controls ability to create new sessions

## UI Customization

### Theme Integration

The plugin is built with Backstage UI (`@backstage/ui`) and follows your app's active light or dark theme through the `--bui-*` CSS custom properties. Customize its appearance by overriding those tokens in your app's theme CSS rather than with Material UI theme overrides.

## Portal Configuration

Portal configuration is managed through the backend plugin. Refer to the [backend configuration guide](../backend/configure.md) for details on:

- Adding training portals
- Configuring authentication
- Managing portal connections
- Setting up session handling

## Environment Variables

The frontend plugin doesn't require specific environment variables, but ensure the backend plugin's environment variables are properly configured as they affect frontend functionality.

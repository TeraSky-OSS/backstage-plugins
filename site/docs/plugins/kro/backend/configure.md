# Configuring the KRO Resources Backend Plugin

## Configuration Options

The plugin can be configured through your `app-config.yaml`:

```yaml
kro:
  # Enable/disable permission controls
  enablePermissions: true
```

!!! important "Permissions are checked for the signed-in user"
    The backend checks the kro.* permissions for the user who makes the request, and it reads from Kubernetes through the core Kubernetes backend on that user's behalf. When the permission framework is enabled, users therefore also need the `kubernetes.proxy` permission from the Kubernetes plugin.

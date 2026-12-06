# Configuring the DevPod Frontend Plugin

This guide covers the configuration options for the DevPod frontend plugin.

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. Its card is added to matching entity pages automatically, and the configuration below in `app-config.yaml` is respected.

## Basic Configuration

Add the following to your `app-config.yaml`:

```yaml
devpod:
  defaultIDE: vscode  # Optional: Set your organization's default IDE
```

## Configuration Options

### Default IDE

The `defaultIDE` setting determines which IDE is pre-selected in the DevPod launcher. If not specified, it defaults to `vscode`.

Supported values:

- `vscode` - Visual Studio Code
- `vscode-insiders` - VS Code Insiders
- `openvscode` - OpenVSCode
- `intellij` - IntelliJ IDEA
- `pycharm` - PyCharm
- `webstorm` - WebStorm
- `goland` - GoLand
- `clion` - CLion
- `phpstorm` - PhpStorm
- `rider` - Rider
- `rubymine` - RubyMine
- `rustrover` - RustRover
- `fleet` - JetBrains Fleet
- `cursor` - Cursor
- `jupyternotebook` - Jupyter Notebook

## Extension Customization

The plugin provides one extension, the entity card `entity-card:devpod/devpod`. Disable it or narrow where it is shown under `app.extensions` in `app-config.yaml`:

```yaml
app:
  extensions:
    # Show the card only on services
    - entity-card:devpod/devpod:
        config:
          filter:
            spec.type: service
    # Or hide it entirely
    # - entity-card:devpod/devpod: false
```

The `filter` setting replaces the default `isDevpodAvailable` check, so keep the `backstage.io/source-location` requirement in mind when you set it.

## Best Practices

1. **IDE Selection**
    - Choose a default IDE that matches your team's primary development environment
    - Consider your developers' preferences and workflows
    - Ensure the selected IDE is installed on development machines

2. **Component Placement**
    - Place the DevPod button where it's easily accessible
    - Consider grouping it with other development-related tools
    - Maintain consistent placement across different entity types

3. **User Experience**
    - Provide clear documentation about available IDEs
    - Ensure DevPod is properly installed on development machines
    - Consider adding links to DevPod installation guides

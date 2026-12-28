# External converters

For testing with an unmodified Zigbee2MQTT before the change is part of a release. No custom image is needed.

## ZNDDMK11LM without color

[`aqara-znddmk11lm-dual-ct.mjs`](aqara-znddmk11lm-dual-ct.mjs) replaces the built-in definition of the Aqara Smart lightstrip driver (`ZNDDMK11LM`, `lumi.dimmer.rcbac1`) for drivers in **dual color temperature mode**. It applies to **all** drivers of this model. Other models are not affected.

|                                                               | Built-in, 2.14.4                                 | This converter                                            |
| ------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| Light `l1`                                                    | on/off, brightness, color temperature, **color** | on/off, brightness, color temperature                     |
| Light `l2`                                                    | on/off, brightness, color temperature            | the same                                                  |
| `dimmer_mode`                                                 | read, write                                      | read only. In Home Assistant a sensor instead of a select |
| Power, energy, voltage, temperature, power outage memory, OTA | yes                                              | the same                                                  |
| Device options such as `transition: 1`                        | yes                                              | the same, `configuration.yaml` needs no change            |

**Do not use it in `rgbw` mode**, there is no way to control the color. The converter does not check the mode.

Tested with Zigbee2MQTT 2.14.4 (zigbee-herdsman-converters 26.139.0) and a simulated device. It has not run on a real driver yet.

### Before installing

1. Back up the Zigbee2MQTT data directory.
2. Check the mode of every driver. Open the device in the frontend, or publish `{"dimmer_mode": ""}` to `zigbee2mqtt/FRIENDLY_NAME/get`. Continue only if it is `dual_ct`.
3. Make sure there is **no other external converter for `lumi.dimmer.rcbac1`**. Zigbee2MQTT does not merge them. Only one is used, and which one depends on the load order. Move the other file out of the directory, because every `.js`, `.cjs` and `.mjs` file in it is loaded. Converters for other models, such as `aqara-airer-h1.mjs`, can stay.

### Install

External converters run with the full permissions of Zigbee2MQTT, so read the file first.

1. Enable external JavaScript in `configuration.yaml`. Do not add an `external_converters:` list, Zigbee2MQTT 2.x loads the directory by itself.

    ```yaml
    advanced:
      enable_external_js: true
    ```

2. Copy `aqara-znddmk11lm-dual-ct.mjs` to the `external_converters` directory inside the data directory. Keep the `.mjs` extension.

    | Setup                 | Directory                                                                                       |
    | --------------------- | ----------------------------------------------------------------------------------------------- |
    | Docker                | `/app/data/external_converters/` in the container                                               |
    | Home Assistant add-on | usually `/config/zigbee2mqtt/external_converters/`, see `data_path` in the add-on configuration |
    | From source           | `data/external_converters/` in the Zigbee2MQTT directory                                        |

3. **Restart Zigbee2MQTT.** The change takes effect after the restart. Pairing again or a new configuration is not needed, and loading the converter sends nothing to the devices.

To update the converter, replace the file under the same name and restart. A copy under a second name is a second converter for the same model.

### Check

1. The log shows `Loaded external converter 'aqara-znddmk11lm-dual-ct.mjs'`.
2. The color picker of `l1` is gone in the frontend and in Home Assistant.
3. On/off, brightness and color temperature work on `l1` and `l2`, with the usual transition.
4. If `color_mode_l1` still shows `xy` from before, set the color temperature of `l1` once.

If the file was renamed to `.invalid`, loading failed. The log shows the reason. Fix it, restore the name and restart.

### Go back

1. Delete the file from the directory, or remove it on the External converters page of the frontend.
2. Restart Zigbee2MQTT. The built-in definition is used again, including the color picker and the writable `dimmer_mode`.

Pairing again is not needed. Also remove the converter once a Zigbee2MQTT release contains the fix, otherwise it keeps replacing the built-in definition.

## Tests

`pnpm test` runs the converter with the source of this repository, see [`test/externalConverters.test.ts`](../test/externalConverters.test.ts).

[`test/z2m-integration.cjs`](test/z2m-integration.cjs) loads it with an unmodified Zigbee2MQTT release. It compares every command with the built-in definition and checks the Home Assistant discovery and the removal. The device and MQTT are simulated. Run it from the root of this repository:

```sh
WORK=$(mktemp -d)
git clone --depth 1 --branch 2.14.4 https://github.com/Koenkk/zigbee2mqtt.git "$WORK/z2m"
(cd "$WORK/z2m" && pnpm install --frozen-lockfile --ignore-scripts && pnpm exec tsc)
Z2M_DIR="$WORK/z2m" TEST_DIR="$WORK/data" node external_converters/test/z2m-integration.cjs
```

# ZNDDMK11LM (`lumi.dimmer.rcbac1`): exposes per dimmer mode

| `dimmer_mode`                  | `l1`                                  | `l2`                                        |
| ------------------------------ | ------------------------------------- | ------------------------------------------- |
| `dual_ct`                      | on/off, brightness, color temperature | on/off, brightness, color temperature       |
| `rgbw`, `rgb` or not known yet | the same, plus `color_xy`             | unchanged. Do not control it in `rgbw` mode |

The mode is attribute `0x0509` of cluster `0xFCC0`: 1 = `dual_ct`, 2 = `rgb`, 3 = `rgbw`.

- The mode comes from a report, a read response or a write that the device accepted. It is stored in `device.meta.dimmerMode`, so it survives a restart.
- The exposes are announced again only when the mode changes.
- The mode is read when the device is configured. The definition version is `0.0.1`, so Zigbee2MQTT configures existing devices once after the update.
- If that read fails, `color_xy` stays visible. Read the mode again by publishing `{"dimmer_mode": ""}` to `zigbee2mqtt/FRIENDLY_NAME/get`.

## Not verified on a real device

1. Reading `0x0509` returns 1 in `dual_ct` mode.
2. The color picker of `l1` disappears after the update and stays away after a restart.
3. On/off, brightness and color temperature still work on `l1` and `l2`.
4. `color_mode_l1` in the state after switching from `rgbw`. It may still be `xy` until the next color temperature report, which Home Assistant may reject. The converter does not clear it.

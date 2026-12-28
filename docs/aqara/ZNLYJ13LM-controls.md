# ZNLYJ13LM (`lumi.airer.acn001`): attributes and controls

Aqara Smart Clothes Drying Rack H1. One endpoint, and no `closuresWindowCovering` cluster. Everything except the light uses UINT8 attributes of cluster `0xFCC0` (`manuSpecificLumi`, manufacturer code `0x115F`).

## Mapping

| Attribute      | Function          | Raw values                 | Property                                                     | Reported by the rack       | Written on the rack                                                  |
| -------------- | ----------------- | -------------------------- | ------------------------------------------------------------ | -------------------------- | -------------------------------------------------------------------- |
| 679 (`0x02A7`) | Motor             | 0 = stop, 1 = up, 2 = down | `state_airer` (`OPEN`, `CLOSE`, `STOP`), `motor_state_airer` | Log                        | 0: log, stopped three times. 1 and 2: confirmed by the owner, no log |
| 680 (`0x02A8`) | Position          | 0 = top, 100 = bottom      | `position_airer`, 100 = top                                  | Log: 0, 7, 10, 12, 91, 100 | 10 from the top: confirmed by the owner, no log                      |
| 688 (`0x02B0`) | Air drying        | 0 = off, 1 = on            | `air_drying`                                                 | Log                        | Confirmed by the owner, no log                                       |
| 689 (`0x02B1`) | Heat drying       | 0 = off, 1 = on            | `heat_drying`                                                | Log                        | Confirmed by the owner, no log                                       |
| 690 (`0x02B2`) | Disinfection (UV) | 0 = off, 1 = on            | `disinfection`                                               | Log                        | Confirmed by the owner, no log                                       |

The light, `effect`, `power_on_behavior`, `identify` and `occupancy` are the same as in the definition that was generated before. For `occupancy` see [ZNLYJ13LM-occupancy.md](ZNLYJ13LM-occupancy.md).

## Evidence

Debug log of one rack with Zigbee2MQTT, 2026-12-23, remote control used, other attributes left out:

```
22:43:25  679=1            up
22:43:38  679=2            down
22:43:57  679=0  680=100   stopped at the bottom
22:44:00  679=1            up
22:44:02  679=0  680=91    stopped on the way
22:44:15  688=1            air drying on
22:44:18  688=0            air drying off
22:44:20  689=1            heat drying on
22:44:22  689=0            heat drying off
22:44:26  690=1            disinfection on
22:44:29  690=0            disinfection off
23:20:21  679=0  680=0  688=0  689=0  690=0   read at the top
```

Stop written from Zigbee2MQTT while the rack was moving:

```
23:32:16  679=2, wrote 679=0, reported 679=0  680=12
23:32:22  679=1, wrote 679=0, reported 679=0  680=10
```

**Direction.** The reporter of [zigbee2mqtt #27788](https://github.com/Koenkk/zigbee2mqtt/issues/27788) assumed that 679=2 is up. The log in that issue shows 679=2 followed by 680=43, and 679=1 followed by 680=0. With 0 = top this is the same direction as above.

## Behavior

- Up and down keep moving until the limit or until a stop.
- The position is reported when the rack stops, not while it moves. If that report is lost, read it again by publishing `{"position_airer": ""}` to `zigbee2mqtt/FRIENDLY_NAME/get`.
- After heat drying is turned off, 689 is 0 at once, but the indicator flashes for a while before the rack stops. A second off during that time stops it at once.
- An unknown motor value is ignored with a warning in the log. A position in the same report is still used.
- Motor, position, drying and disinfection commands are refused for groups.
- The definition version is `0.0.1`, so a rack that is already paired is configured again after the update. From cluster `0xFCC0` this reads the five attributes above and writes nothing. The light and occupancy features run their usual setup, such as binding and reporting for occupancy.

## Differences from the external converter

An installed [external converter](https://github.com/ipapamagic/Zigbee2mqtt-external-converter) takes precedence over this definition. After removing it:

This library only accepts `ON` and `OFF` for the drying and disinfection functions. Everything else, including `true` and `false`, is refused with an error and nothing is sent, so change automations that send `true` or `false` first.

| Property                                                     | External converter                 | This library                    |
| ------------------------------------------------------------ | ---------------------------------- | ------------------------------- |
| `air_drying`, `heat_drying`, `disinfection`                  | `true`, `false`                    | `ON`, `OFF`                     |
| `motor_state_airer`                                          | `up`, `down`, `stopped`, `unknown` | `opening`, `closing`, `stopped` |
| `occupancy` in Home Assistant                                | Device class `running`             | No device class                 |
| Stop, air drying off and disinfection off when sending fails | Sent again once                    | Not sent again                  |

## Not verified

This version has not run on a real rack. Try these with an empty rack, a clear area below it and the remote control at hand:

1. After the update the five states have a value.
2. Up, stop, down, stop from a position halfway.
3. A position slightly above and one slightly below the current one. Only 90 % from the top was tested.
4. Air drying, disinfection and heat drying on and off, one at a time.
5. The light still works.

Not supported because no attribute is known: setting the top and bottom limits, and obstacle or overload reports.

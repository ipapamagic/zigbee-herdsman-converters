# ZNLYJ13LM (`lumi.airer.acn001`): what does `occupancy` mean?

Diagnosis of the `occupancy` property of the Aqara Smart Clothes Drying Rack H1, 2026-12-28.

**Conclusion: it is probably a presence sensor, but no controlled test on a real rack has confirmed it. No converter code was changed.**

## Current behavior

| Source                                                                                                               | Property                          | Home Assistant device class                         |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------- |
| This library. It has no definition for the rack, so one is generated from the clusters                               | `occupancy`, from `m.occupancy()` | `occupancy`                                         |
| External converter in [Zigbee2mqtt-external-converter](https://github.com/ipapamagic/Zigbee2mqtt-external-converter) | `occupancy`, from `m.occupancy()` | `running`, set by `meta.overrideHaDiscoveryPayload` |

`running` exists only in the external converter. It was chosen there because the trigger was unknown, not because a test showed that the value follows the motor. **There is nothing to correct in this repository.**

The generated result was checked with this library in Zigbee2MQTT 2.14.4 and a simulated device that has the clusters from issue #27788.

## Payload

Cluster `msOccupancySensing` (`0x0406`), attribute `occupancy` (`0x0000`), endpoint 1. Bit 0 set means occupied:

| Raw | Published              |
| --- | ---------------------- |
| 0   | `{"occupancy": false}` |
| 1   | `{"occupancy": true}`  |

## Evidence

| Source                                                                                                                                                                                                             | Finding                                                                                                                                           | Supports presence                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Zigbee Cluster Library                                                                                                                                                                                             | This attribute reports occupancy. It is not a motor or running state                                                                              | Yes                                                                           |
| [Sprut.hub #2453](https://github.com/sprut/Hub/issues/2453), attribute list of a real rack                                                                                                                         | `0x0001` sensor type = 1 and `0x0002` sensor type bitmap = 2. Both mean ultrasonic                                                                | Yes, the device declares a sensor. It does not prove the technology           |
| [Official manual](https://static-resource.aqara.com/temp/%E8%AF%B4%E6%98%8E%E4%B9%A6%EF%BC%9AAqara%E6%99%BA%E8%83%BD%E6%99%BE%E8%A1%A3%E6%9C%BAH1%E8%AF%B4%E6%98%8E%E4%B9%A6_1656555931326.pdf) (Chinese), panel 9 | With the app setting "人体感应开关" (human sensing switch) on, the UV light turns off when someone is active nearby, and on again when they leave | Yes, the rack can detect people. It does not mention Zigbee                   |
| [AqaraGateway](https://github.com/niceboygithub/AqaraGateway/blob/2b69a6239e11cfb9c085b0252e05d56f718d1b25/custom_components/aqara_gateway/core/utils.py#L1578)                                                    | Maps hub resource `3.1.85` to `occupancy`, and `14.1.85` to the motor                                                                             | Yes, they are separate                                                        |
| Test notes of the external converter, 2026-12-23 and 24                                                                                                                                                            | The value changed around movements, and also became 1 while the rack stood still                                                                  | Unclear. It is not a pure motor state, but where people were was not recorded |
| [zigbee2mqtt #27406](https://github.com/Koenkk/zigbee2mqtt/issues/27406)                                                                                                                                           | "Occupancy, i am not sure if it works or not as nothing happens"                                                                                  | Unclear. The human sensing switch may have been off                           |
| [zigbee2mqtt #27788](https://github.com/Koenkk/zigbee2mqtt/issues/27788)                                                                                                                                           | The database entry has `occupancy: 0`. No occupancy report in the posted log                                                                      | Unclear                                                                       |

No maintainer has replied on either issue. Both are closed.

### What is missing

- A log in which a person comes and goes while the rack does not move.
- A log in which the rack moves while nobody is near.
- How long the value stays 1 after a person leaves.
- Whether the sensor reports while the human sensing switch is off. No known Zigbee attribute controls this switch.

## Test plan

Nothing here writes a new attribute. Empty the rack, keep the area below it clear, and keep UV and heat drying off. Set the log level to `debug` and write down the time of every step.

First publish `{"occupancy": ""}` to `zigbee2mqtt/FRIENDLY_NAME/get`. The answer shows that the attribute can be read. Then:

| Step | Rack                                  | Person                                                                              | Expected for presence | Expected for running |
| ---- | ------------------------------------- | ----------------------------------------------------------------------------------- | --------------------- | -------------------- |
| A    | Still                                 | Out of the room for 10 minutes                                                      | 0                     | 0                    |
| B    | Still                                 | Comes in and walks below the rack for 1 minute                                      | **1**                 | **0**                |
| C    | Still                                 | Leaves for 10 minutes                                                               | 0 after a delay       | 0                    |
| D    | Moves up, then down for a few seconds | Out of the room. Start and stop it from Zigbee2MQTT while watching through a camera | **0**                 | **1**                |

Repeat B and C three times and D twice. Do not do step D without a camera view and a way to stop the rack. Compare with the motor reports (`manuSpecificLumi`, attribute 679).

| Result                          | Action                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| B is always 1, D is always 0    | Presence confirmed. Apply the change below                                         |
| B is always 1, D is sometimes 1 | Presence, but the moving rack also triggers it. Apply the change and document this |
| B is always 0, D is always 1    | Not presence. Keep `running`                                                       |
| The value never changes         | Inconclusive. The human sensing switch may be off. Keep the current state          |

## Change after confirmation

- **External converter:** remove `overrideHaDiscoveryPayload` from `meta`, together with its test and the notes in the README. Home Assistant then uses the `occupancy` device class. The property name and values stay the same, but automations that use the device class need a check.
- **This library:** a future `ZNLYJ13LM` definition should use `m.occupancy()` without an override. Until the test is done, leave `occupancy` out of that pull request or state clearly that it is not verified.

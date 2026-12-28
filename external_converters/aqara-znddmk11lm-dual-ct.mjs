/**
 * External converter for the Aqara Smart lightstrip driver (ZNDDMK11LM / lumi.dimmer.rcbac1) in dual color temperature mode.
 *
 * Same as the built-in definition of Zigbee2MQTT 2.14.4, except:
 * - `l1` and `l2` only have on/off, brightness and color temperature, color is neither exposed nor accepted.
 * - `dimmer_mode` is read-only, because the rgbw mode needs the color control that is left out here.
 *
 * There is deliberately no `configure` and no `version`: loading this file sends nothing to the device, and a later
 * Zigbee2MQTT version with a built-in fix can still configure the device by itself.
 * Installation and removal: README.md
 */
import * as exposes from "zigbee-herdsman-converters/lib/exposes";
import * as lumi from "zigbee-herdsman-converters/lib/lumi";
import * as m from "zigbee-herdsman-converters/lib/modernExtend";

const e = exposes.presets;
const ea = exposes.access;

const light = m.light({colorTemp: {range: undefined}});

const COLOR_ATTRIBUTES = ["currentX", "currentY", "currentHue", "currentSaturation", "enhancedCurrentHue"];

/**
 * Ignores reported color values and color modes, also those that are still in the state from before. Otherwise a color
 * temperature is calculated from them, and Home Assistant gets a color mode that the light does not support.
 */
const withoutColor = (converter) => ({
    ...converter,
    convert: (model, msg, publish, options, meta) => {
        const data = Object.fromEntries(
            Object.entries(msg.data).filter(([key, value]) => !COLOR_ATTRIBUTES.includes(key) && !(key === "colorMode" && value !== 2)),
        );
        if (Object.keys(data).length === 0) return;
        const state = Object.fromEntries(Object.entries(meta.state ?? {}).filter(([key]) => !/^color(_mode)?(_l[12])?$/.test(key)));
        return converter.convert(model, {...msg, data}, publish, options, {...meta, state});
    },
});

const colorTempLight = (endpoint) => e.light_brightness_colortemp([153, 370]).removeFeature("color_temp_startup").withEndpoint(endpoint);

export default {
    zigbeeModel: ["lumi.dimmer.rcbac1"],
    // Do not change, the Lumi converters depend on this name
    model: "ZNDDMK11LM",
    vendor: "Aqara",
    description: "Smart lightstrip driver (dual color temperature)",
    fromZigbee: [
        lumi.fromZigbee.lumi_power,
        lumi.fromZigbee.lumi_specific,
        ...light.fromZigbee.map((c) => (c.cluster === "lightingColorCtrl" ? withoutColor(c) : c)),
    ],
    toZigbee: [
        {key: ["dimmer_mode"], convertGet: lumi.toZigbee.lumi_dimmer_mode.convertGet},
        lumi.toZigbee.lumi_switch_power_outage_memory,
        ...light.toZigbee,
    ],
    exposes: [
        e.power(),
        e.energy(),
        e.voltage(),
        e.device_temperature(),
        e.power_outage_memory(),
        colorTempLight("l1"),
        colorTempLight("l2"),
        e.enum("dimmer_mode", ea.STATE_GET, ["dual_ct", "rgb", "rgbw"]).withDescription("Reported mode (read-only), this converter is for dual_ct"),
    ],
    extend: [
        lumi.lumiModernExtend.addManuSpecificLumiCluster(),
        m.deviceEndpoints({endpoints: {l1: 1, l2: 2}}),
        lumi.lumiModernExtend.lumiZigbeeOTA(),
    ],
};

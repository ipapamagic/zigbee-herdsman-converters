import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
// @ts-expect-error JavaScript without types
import dualCt from "../external_converters/aqara-znddmk11lm-dual-ct.mjs";
import {addExternalDefinition, findByDevice, removeExternalDefinitions} from "../src/index";
import type {DefinitionExposesFunction, Fz, KeyValueAny, Tz} from "../src/lib/types";
import {mockDevice} from "./utils";

describe("External converter ZNDDMK11LM dual color temperature", () => {
    const createDevice = () =>
        mockDevice({
            modelID: "lumi.dimmer.rcbac1",
            endpoints: [
                {ID: 1, inputClusterIDs: [6, 8, 768, 0xfcc0]},
                {ID: 2, inputClusterIDs: [6, 8, 768]},
            ],
        });
    const exposesOf = (definition: Awaited<ReturnType<typeof findByDevice>>, device: ReturnType<typeof createDevice>) =>
        typeof definition.exposes === "function" ? (definition.exposes as DefinitionExposesFunction)(device, {}) : definition.exposes;

    beforeEach(() => {
        addExternalDefinition({...dualCt, externalConverterName: "dual-ct.mjs"});
    });

    afterEach(() => {
        removeExternalDefinitions("dual-ct.mjs");
    });

    it("overrides the built-in definition and only removes color", async () => {
        const device = createDevice();
        const definition = await findByDevice(device);
        const exposes = exposesOf(definition, device);
        expect(definition.externalConverterName).toBe("dual-ct.mjs");
        expect(JSON.stringify(exposes)).not.toMatch(/color_xy|color_hs/);
        expect(exposes.filter((e) => e.type === "light").map((e) => [e.endpoint, e.features.map((f) => f.name)])).toStrictEqual([
            ["l1", ["state", "brightness", "color_temp"]],
            ["l2", ["state", "brightness", "color_temp"]],
        ]);
        expect(definition.toZigbee.some((c) => c.key?.includes("color"))).toBe(false);
        expect(definition.options.map((o) => o.name)).toContain("transition");
        // Otherwise a later built-in definition with a fix would not be configured
        expect(definition.version).toBe("0.0.0");

        removeExternalDefinitions("dual-ct.mjs");
        const builtIn = await findByDevice(device);
        expect(builtIn.externalConverterName).toBeUndefined();
        expect(exposes.map((e) => e.property)).toStrictEqual(exposesOf(builtIn, device).map((e) => e.property));
    });

    it.each([
        {name: "device option", options: {transition: 1}, message: {}, transtime: 10},
        {name: "message before device option", options: {transition: 1}, message: {transition: 3}, transtime: 30},
        {name: "none", options: {}, message: {}, transtime: 0},
    ])("uses the transition of: $name", async ({options, message, transtime}) => {
        const device = createDevice();
        const definition = await findByDevice(device);
        const endpoint = device.getEndpoint(1);
        const meta = {device, endpoint_name: "l1", mapped: definition, message, options, state: {}} as unknown as Tz.Meta;
        await definition.toZigbee.find((c) => c.key?.includes("color_temp")).convertSet(endpoint, "color_temp", 250, meta);
        const {calls} = vi.mocked(endpoint.command).mock;
        expect(calls[0].slice(0, 2)).toStrictEqual(["lightingColorCtrl", "moveToColorTemp"]);
        expect(calls[0][2]).toMatchObject({colortemp: 250, transtime});
    });

    it("ignores color reports and an old color state", async () => {
        const device = createDevice();
        const definition = await findByDevice(device);
        const converter = definition.fromZigbee.find((c) => c.cluster === "lightingColorCtrl");
        const convert = (data: KeyValueAny, state: KeyValueAny) =>
            converter.convert(definition, {data, endpoint: device.getEndpoint(1)} as never, vi.fn(), {}, {device, state} as unknown as Fz.Meta);
        const oldState = {color_l1: {x: 0.7, y: 0.3}, color_mode_l1: "xy", color_temp_l1: 153};
        expect(await convert({currentX: 20000, currentY: 20000, colorMode: 1}, oldState)).toBeUndefined();
        expect(await convert({colorTemperature: 250}, oldState)).toStrictEqual({color_temp_l1: 250, color_mode_l1: "color_temp"});
    });
});

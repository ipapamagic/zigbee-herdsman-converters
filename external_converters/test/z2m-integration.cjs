/**
 * Loads the ZNDDMK11LM external converter with the real code of an unmodified Zigbee2MQTT release. The device and MQTT are
 * simulated: nothing connects to a network, and only TEST_DIR is written.
 *
 * Usage: Z2M_DIR=<built zigbee2mqtt> TEST_DIR=<empty directory> node external_converters/test/z2m-integration.cjs
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {Z2M_DIR, TEST_DIR} = process.env;
assert.ok(Z2M_DIR && TEST_DIR, "Set Z2M_DIR and TEST_DIR");
const root = path.resolve(Z2M_DIR);
const data = path.resolve(TEST_DIR);
const converterDir = path.join(data, "external_converters");
const name = "aqara-znddmk11lm-dual-ct.mjs";
fs.mkdirSync(data, {recursive: true});
assert.deepEqual(fs.readdirSync(data), [], "TEST_DIR must be empty");
fs.mkdirSync(converterDir);
fs.copyFileSync(path.join(__dirname, "..", name), path.join(converterDir, name));
fs.writeFileSync(
    path.join(data, "configuration.yaml"),
    `version: 5
mqtt:
  server: mqtt://localhost:1
serial: {}
homeassistant:
  enabled: true
advanced:
  log_level: error
  log_output: [console]
  enable_external_js: true
devices:
  '0x0000000000000001':
    friendly_name: strip
    transition: 1
  '0x0000000000000002':
    friendly_name: other
`,
);
process.env.ZIGBEE2MQTT_DATA = data;

const load = (file) => require(path.join(root, "dist", file)).default;
require(path.join(root, "dist/util/settings")).reRead();
load("util/logger").init();
const [Device, EventBus, ExternalConverters, HomeAssistant, Publish, Receive] = [
    "model/device",
    "eventBus",
    "extension/externalConverters",
    "extension/homeassistant",
    "extension/publish",
    "extension/receive",
].map(load);
const herdsman = (file) => require(path.join(root, "node_modules/zigbee-herdsman/dist/controller/model", file)).default;
const ZhDevice = herdsman("device");
herdsman("entity").injectDatabase({update: () => {}, *getEntriesIterator() {}});
ZhDevice.byIeeeAddr("0x0000000000000000"); // initializes the device cache

const sent = [];
function createDevice(id, modelId) {
    const endpoint = (epId) => ({
        profId: 260,
        epId,
        devId: 258,
        inClusterList: [0, 3, 4, 5, 6, 8, 768, 0xfcc0],
        outClusterList: [10, 25],
        binds: [],
        meta: {},
        clusters: {lightingColorCtrl: {attributes: {colorCapabilities: 16, colorTempPhysicalMin: 153, colorTempPhysicalMax: 370}}},
    });
    const ieeeAddr = `0x000000000000000${id}`;
    const zh = ZhDevice.fromDatabaseEntry({
        id,
        type: "Router",
        ieeeAddr,
        nwkAddr: id,
        manufId: 0x115f,
        manufName: "LUMI",
        modelId,
        interviewState: "SUCCESSFUL",
        meta: {configured: "0.0.0"},
        endpoints: {1: endpoint(1), 2: endpoint(2)},
    });
    ZhDevice.devices.set(ieeeAddr, zh);
    for (const ep of zh.endpoints) {
        ep.command = async (cluster, command, payload) => void sent.push([ep.ID, "command", cluster, command, payload]);
        ep.write = async (cluster, attributes) => void sent.push([ep.ID, "write", cluster, attributes]);
        ep.read = (cluster, attributes) => {
            sent.push([ep.ID, "read", cluster, attributes]);
            return Promise.resolve({});
        };
    }
    return new Device(zh);
}

const strip = createDevice(1, "lumi.dimmer.rcbac1");
const other = createDevice(2, "lumi.light.acn003");
const devices = [strip, other];
let states = {};
const errors = [];
const logger = load("util/logger");
logger.error = (message) => void errors.push(String(message));
const zigbee = {
    resolveDevicesDefinitions: async (ignoreCache) => {
        for (const device of devices) await device.resolveDefinition(ignoreCache);
    },
    resolveEntity: () => strip,
    resolveEntityAndEndpoint: () => ({ID: "strip", endpointID: undefined, entity: strip}),
    firstCoordinatorEndpoint: () => strip.zh.endpoints[0],
};
const state = {get: () => states, set: (_, update) => Object.assign(states, update)};
const eventBus = new EventBus();
const make = (Extension) =>
    new Extension(
        zigbee,
        {publish: async () => {}},
        state,
        async (_, payload) => void Object.assign(states, payload),
        eventBus,
        async () => {},
        async () => {},
        async () => {},
    );

async function set(publish, message, type = "set") {
    sent.length = 0;
    errors.length = 0;
    await publish.onMQTTMessage({topic: `zigbee2mqtt/strip/${type}`, message: JSON.stringify(message)});
    return {sent: structuredClone(sent), errors: [...errors]};
}

const COMMANDS = [];
for (const l of ["l1", "l2"]) {
    COMMANDS.push({[`state_${l}`]: "ON"}, {[`state_${l}`]: "OFF"}, {[`brightness_${l}`]: 100}, {[`color_temp_${l}`]: 250});
    COMMANDS.push({[`brightness_${l}`]: 50, transition: 3}, {[`color_temp_${l}`]: 300, transition: 0});
    COMMANDS.push({[`state_${l}`]: "ON", [`brightness_${l}`]: 200, [`color_temp_${l}`]: 200});
}
COMMANDS.push({power_outage_memory: true});

const lights = (ha) =>
    Object.fromEntries(
        ha
            .getConfigs(strip)
            .filter((c) => c.type === "light")
            .map((c) => [c.object_id, c.discovery_payload.supported_color_modes]),
    );
const exposed = () => strip.exposes().map((e) => (e.type === "light" ? `light_${e.endpoint}` : e.name));
const features = (endpoint) =>
    strip
        .exposes()
        .find((e) => e.type === "light" && e.endpoint === endpoint)
        .features.map((f) => f.name);

// Without this a pending promise could end the process early with exit code 0.
process.exitCode = 1;
const keepAlive = setInterval(() => {}, 1000);

(async () => {
    const publish = make(Publish);
    await publish.start();
    const receive = make(Receive);
    const ha = make(HomeAssistant);
    const run = async () => {
        const result = [];
        for (const command of COMMANDS) {
            states = {};
            result.push(await set(publish, command));
        }
        return result;
    };
    const report = (cluster, data, endpoint = 0) =>
        receive.onDeviceMessage({
            device: strip,
            endpoint: strip.zh.endpoints[endpoint],
            cluster,
            type: "attributeReport",
            data,
            groupID: 0,
            linkquality: 100,
            meta: {},
        });

    // Built-in definition: shows the problem
    await zigbee.resolveDevicesDefinitions();
    const builtIn = strip.definition;
    const otherDefinition = other.definition.model;
    assert.equal(builtIn.model, "ZNDDMK11LM");
    assert.equal(builtIn.externalConverterName, undefined);
    assert.ok(features("l1").includes("color_xy"), "the built-in definition is expected to expose color");
    const builtInExposed = exposed();
    const builtInCommands = await run();

    // Loaded from the data directory, like on a start of Zigbee2MQTT
    const converters = make(ExternalConverters);
    sent.length = 0;
    await converters.start();
    assert.deepEqual(
        fs.readdirSync(converterDir).filter((f) => f !== "node_modules"),
        [name],
        "the file must not be renamed to .invalid",
    );
    assert.equal(strip.definition.externalConverterName, name);
    assert.deepEqual(sent, [], "loading must not send anything");
    assert.equal(other.definition.model, otherDefinition);
    assert.equal(other.definition.externalConverterName, undefined);

    assert.deepEqual(features("l1"), ["state", "brightness", "color_temp"]);
    assert.deepEqual(features("l2"), ["state", "brightness", "color_temp"]);
    assert.deepEqual(lights(ha), {light_l1: ["color_temp"], light_l2: ["color_temp"]});
    assert.deepEqual(exposed(), builtInExposed, "nothing else may disappear");
    assert.ok(!/color_xy|color_hs/.test(JSON.stringify(strip.exposes())));

    // Every command, with `transition: 1` from the device options, is sent exactly like before
    const externalCommands = await run();
    assert.deepEqual(externalCommands, builtInCommands);
    for (const [i, {sent: messages, errors: failed}] of externalCommands.entries()) {
        assert.ok(messages.length > 0 && failed.length === 0, JSON.stringify([COMMANDS[i], failed]));
    }
    assert.ok(strip.definition.options.some((o) => o.name === "transition"));
    states = {};
    const transtime = async (message) => (await set(publish, message)).sent[0][4].transtime;
    assert.equal(await transtime({brightness_l1: 100}), 10);
    assert.equal(await transtime({color_temp_l1: 250}), 10);
    assert.equal(await transtime({color_temp_l2: 250}), 10);
    assert.equal(await transtime({brightness_l1: 100, transition: 3}), 30);

    // Color and mode changes are refused
    for (const message of [{color_l1: {x: 0.3, y: 0.3}}, {color_l1: {hex: "#FF0000"}}, {color_l2: {x: 0.3, y: 0.3}}, {dimmer_mode: "rgbw"}]) {
        const result = await set(publish, message);
        assert.deepEqual(result.sent, [], JSON.stringify(message));
        assert.equal(result.errors.length, 1, JSON.stringify(message));
    }
    assert.deepEqual((await set(publish, {dimmer_mode: ""}, "get")).sent, [[1, "read", "manuSpecificLumi", [0x0509]]]);

    // Reports
    states = {};
    await report("manuSpecificLumi", {1289: 1});
    await report("genOnOff", {onOff: 1});
    await report("genLevelCtrl", {currentLevel: 120});
    await report("lightingColorCtrl", {colorTemperature: 250, colorMode: 2});
    await report("lightingColorCtrl", {colorTemperature: 300, colorMode: 2}, 1);
    await report("lightingColorCtrl", {currentX: 20000, currentY: 20000, colorMode: 1});
    const {linkquality, ...reported} = states;
    assert.deepEqual(reported, {
        dimmer_mode: "dual_ct",
        state_l1: "ON",
        brightness_l1: 120,
        color_temp_l1: 250,
        color_mode_l1: "color_temp",
        color_temp_l2: 300,
        color_mode_l2: "color_temp",
    });

    // A color that is still in the state from the built-in definition has no influence
    states = {color_l1: {x: 0.7, y: 0.3}, color_mode_l1: "xy", color_temp_l1: 153};
    await report("lightingColorCtrl", {colorTemperature: 250});
    assert.equal(states.color_temp_l1, 250);
    assert.equal(states.color_mode_l1, "color_temp");

    // Removing the converter brings the built-in definition back
    await converters.onMQTTMessage({topic: "zigbee2mqtt/bridge/request/converter/remove", message: JSON.stringify({name})});
    assert.equal(strip.definition.externalConverterName, undefined);
    assert.ok(features("l1").includes("color_xy"));
    await converters.stop();

    const version = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8")).version;
    console.log(`OK (Zigbee2MQTT ${version("package.json")}, converters ${version("node_modules/zigbee-herdsman-converters/package.json")})`);
    process.exitCode = 0;
    clearInterval(keepAlive);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});

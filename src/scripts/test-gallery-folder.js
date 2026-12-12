const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(persist) {
  let control;
  const changes = [];
  const context = {
    CMS: {
      getWidget: () => ({ control() {}, preview() {}, schema: {} }),
      registerWidget(name, component) {
        assert.equal(name, "gallery-folder");
        control = component;
      }
    },
    document: { createElement: () => ({ webkitdirectory: false }) },
    createClass: spec => spec,
    h() {},
    console: { error() {} },
    Set, Array
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "gallery-folder.js"), "utf8"), context);
  const instance = {
    props: {
      config: { media_folder: "src/assets/img/uploads", public_folder: "/assets/img/uploads" },
      field: {},
      value: ["/assets/img/uploads/existing.jpg"],
      onPersistMedia: persist,
      onChange: value => changes.push(Array.from(value))
    },
    state: control.getInitialState(),
    setState(next) { Object.assign(this.state, next); }
  };
  return { control, instance, changes };
}

function event(files) {
  return { target: { files, value: "selected" } };
}

test("folder photos use Decap draft uploads and are appended in order", async () => {
  const calls = [];
  const { control, instance, changes } = setup(async file => {
    calls.push(file.name);
    return { type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/" + file.name } };
  });
  const input = event([{ name: "one.jpg", size: 10 }, { name: "note.txt", size: 10 }, { name: "two.png", size: 10 }]);
  await control.upload.call(instance, input);
  assert.deepEqual(calls, ["one.jpg", "two.png"]);
  assert.deepEqual(changes.at(-1), ["/assets/img/uploads/existing.jpg", "/assets/img/uploads/one.jpg", "/assets/img/uploads/two.png"]);
  assert.match(instance.state.message, /přeskočeny: 1/);
  assert.equal(input.target.value, "");
});

test("folder validation rejects HEIC and duplicate filenames before uploading", async () => {
  let called = false;
  const { control, instance } = setup(async () => { called = true; });
  await control.upload.call(instance, event([{ name: "one.jpg" }, { name: "phone.HEIC" }]));
  assert.match(instance.state.error, /HEIC\/HEIF/);
  await control.upload.call(instance, event([{ name: "one.jpg" }, { name: "ONE.JPG" }]));
  assert.match(instance.state.error, /stejným názvem/);
  assert.equal(called, false);
});

test("folder validation rejects oversized files and folders without photos", async () => {
  let called = false;
  const { control, instance } = setup(async () => { called = true; });
  instance.props.config.max_file_size = 100;
  await control.upload.call(instance, event([{ name: "large.jpg", size: 101 }]));
  assert.match(instance.state.error, /překračuje povolenou velikost/);
  await control.upload.call(instance, event([{ name: "note.txt", size: 10 }]));
  assert.match(instance.state.error, /Nebyla nalezena žádná fotografie/);
  assert.equal(called, false);
});

test("folder uploads accept persisted media and reject unexpected paths", async () => {
  const { control, instance, changes } = setup(async file => ({
    type: "MEDIA_PERSIST_SUCCESS",
    payload: { file: { path: file.name === "one.jpg"
      ? "src/assets/img/uploads/one.jpg"
      : "unexpected/two.jpg" } }
  }));
  await control.upload.call(instance, event([{ name: "one.jpg" }, { name: "two.jpg" }]));
  assert.deepEqual(changes.at(-1), ["/assets/img/uploads/existing.jpg", "/assets/img/uploads/one.jpg"]);
  assert.match(instance.state.error, /neplatnou cestu.*1 z 2/);
  assert.equal(instance.state.message, "");
  assert.equal(instance.state.busy, false);
});

test("failed or cancelled uploads keep successful files and report partial completion", async () => {
  const { control, instance, changes } = setup(async file => file.name === "one.jpg"
    ? { type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/one.jpg" } }
    : undefined);
  await control.upload.call(instance, event([{ name: "one.jpg" }, { name: "two.jpg" }]));
  assert.deepEqual(changes.at(-1), ["/assets/img/uploads/existing.jpg", "/assets/img/uploads/one.jpg"]);
  assert.match(instance.state.error, /1 z 2/);
  assert.equal(instance.state.busy, false);
});

test("saving is blocked while files are being prepared", () => {
  const { control, instance } = setup(() => {});
  instance.state.busy = true;
  assert.match(control.isValid.call(instance).error.message, /Počkejte/);
});

test("gallery widget refreshes when selected media changes", () => {
  const { control, instance } = setup(() => {});
  instance.props.mediaPaths = {};
  assert.equal(control.shouldComponentUpdate.call(instance, { ...instance.props, mediaPaths: {} }), true);
});

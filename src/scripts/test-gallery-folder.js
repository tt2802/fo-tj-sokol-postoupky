const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

function setup(persist) {
  let control;
  const changes = [];
  const revoked = [];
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
    h: (type, props, ...children) => ({ type, props, children }),
    console: { error() {} },
    URL: { createObjectURL: file => "blob:" + file.name, revokeObjectURL: url => revoked.push(url) },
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
      onChange: value => { changes.push(Array.from(value)); instance.props.value = value; }
    },
    state: control.getInitialState(),
    setState(next) { Object.assign(this.state, typeof next === "function" ? next(this.state) : next); }
  };
  Object.assign(instance, control);
  return { control, instance, changes, context, revoked };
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

test("folder uploads supported images while reporting skipped HEIC files", async () => {
  const { control, instance, changes } = setup(async file => ({
    type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/" + file.name }
  }));
  await control.upload.call(instance, event([{ name: "one.jpg" }, { name: "phone.HEIC" }, { name: "other.heif" }]));
  assert.deepEqual(changes.at(-1), ["/assets/img/uploads/existing.jpg", "/assets/img/uploads/one.jpg"]);
  assert.match(instance.state.message, /phone\.HEIC, other\.heif/);
  assert.match(instance.state.message, /Převeďte je na JPG/);
});

test("folder validation rejects duplicate filenames before uploading", async () => {
  let called = false;
  const { control, instance } = setup(async () => { called = true; });
  await control.upload.call(instance, event([{ name: "one.jpg" }, { name: "ONE.JPG" }]));
  assert.match(instance.state.error, /stejným názvem/);
  assert.equal(called, false);
});

test("a HEIC-only selection reports the skipped filenames", async () => {
  const { control, instance } = setup(async () => { throw new Error("unexpected upload"); });
  await control.upload.call(instance, event([{ name: "phone.HEIC" }]));
  assert.match(instance.state.error, /phone\.HEIC/);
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

test("phone selection previews, reorders and removes photos before preparing the chosen cover", async () => {
  const calls = [];
  const { instance, changes, revoked } = setup(async file => {
    calls.push(file.name);
    return { type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/" + file.name } };
  });
  instance.selectPhotos(event([{ name: "one.jpg" }, { name: "skip.HEIC" }, { name: "two.png" }, { name: "three.jpg" }]));
  assert.match(instance.state.notice, /skip\.HEIC/);
  assert.match(instance.isValid().error.message, /Nejdříve/);
  instance.movePhoto(1, -1);
  instance.removePhoto(2);
  instance.state.coverPreview = "blob:two.png";
  await instance.uploadPending();
  assert.deepEqual(calls, ["two.png", "one.jpg"]);
  assert.deepEqual(JSON.parse(JSON.stringify(changes.at(-1))), [
    "/assets/img/uploads/existing.jpg",
    { photo: "/assets/img/uploads/two.png", galleryCover: true },
    "/assets/img/uploads/one.jpg"
  ]);
  assert.equal(instance.state.pending.length, 0);
  assert.deepEqual(revoked.sort(), ["blob:one.jpg", "blob:three.jpg", "blob:two.png"]);
  assert.equal(instance.isValid(), true);
});

test("a failed batch retains only unprepared photos for retry", async () => {
  const { instance, changes } = setup(async file => file.name === "one.jpg"
    ? { type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/one.jpg" } }
    : undefined);
  instance.selectPhotos(event([{ name: "one.jpg" }, { name: "two.jpg" }]));
  await instance.uploadPending();
  assert.deepEqual(Array.from(instance.state.pending, item => item.file.name), ["two.jpg"]);
  assert.deepEqual(changes.at(-1), ["/assets/img/uploads/existing.jpg", "/assets/img/uploads/one.jpg"]);
  assert.match(instance.state.error, /1 z 2/);
});

test("optional resizing respects image orientation and bounds before uploading", async () => {
  let uploaded, options, dimensions, closed = false;
  const { instance, context } = setup(async file => {
    uploaded = file;
    return { type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/" + file.name } };
  });
  context.createImageBitmap = async (file, settings) => {
    options = settings;
    return { width: 4000, height: 3000, close() { closed = true; } };
  };
  context.document.createElement = tag => {
    if (tag !== "canvas") return { webkitdirectory: false };
    const canvas = {
      getContext: () => ({ drawImage(bitmap, x, y, width, height) { dimensions = [width, height]; } }),
      toBlob: callback => callback({ type: "image/jpeg", size: 1000 })
    };
    return canvas;
  };
  context.File = class {
    constructor(parts, name, metadata) { this.name = name; this.size = parts[0].size; this.type = metadata.type; }
  };
  instance.selectPhotos(event([{ name: "large.jpg", size: 10000 }]));
  instance.state.resize = true;
  await instance.uploadPending();
  assert.equal(options.imageOrientation, "from-image");
  assert.deepEqual(dimensions, [2000, 1500]);
  assert.equal(uploaded.size, 1000);
  assert.equal(uploaded.name, "large.jpg");
  assert.equal(closed, true);
});

test("unsupported resizing keeps the selected photo and reports an error", async () => {
  const { instance } = setup(async () => { throw new Error("must not upload"); });
  instance.selectPhotos(event([{ name: "large.jpg", size: 10000 }]));
  instance.state.resize = true;
  await instance.uploadPending();
  assert.match(instance.state.error, /neumí bezpečně zmenšit/);
  assert.equal(instance.state.pending.length, 1);
});

test("the image picker sees paths and retains the chosen cover when its selection changes", () => {
  const { instance, changes } = setup(() => {});
  instance.props.value = Immutable.fromJS([
    "/one.jpg", { photo: "/two.jpg", galleryCover: true }
  ]);
  const image = instance.render().children[0].children[0];
  assert.deepEqual(image.props.value.toJS(), ["/one.jpg", "/two.jpg"]);
  image.props.onChange(Immutable.fromJS(["/two.jpg", "/three.jpg"]));
  assert.deepEqual(JSON.parse(JSON.stringify(changes.at(-1))), [
    { photo: "/two.jpg", galleryCover: true }, "/three.jpg"
  ]);
});

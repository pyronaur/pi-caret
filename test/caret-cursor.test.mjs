import { CURSOR_MARKER } from "@earendil-works/pi-tui";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	default as piCaret,
	injectMarkerAtSoftCursor,
	renderCaretCursor,
	stripSoftCursorAtMarker,
} from "../src/index.ts";

function createFakeTui() {
	let showHardwareCursor = false;
	return {
		terminal: { rows: 40 },
		getShowHardwareCursor() {
			return showHardwareCursor;
		},
		setShowHardwareCursor(value) {
			showHardwareCursor = value;
		},
	};
}

void describe("pi-caret", () => {
	void test("strips Pi's reverse-video cursor after the hardware cursor marker", () => {
		const line = `hello ${CURSOR_MARKER}\u001b[7mw\u001b[0morld`;

		assert.equal(stripSoftCursorAtMarker(line), `hello ${CURSOR_MARKER}world`);
	});

	void test("removes the synthetic blank cursor cell at end of line", () => {
		const line = `hello${CURSOR_MARKER}\u001b[7m \u001b[0m  `;

		assert.equal(stripSoftCursorAtMarker(line), `hello${CURSOR_MARKER}  `);
	});

	void test("can infer the hardware cursor marker from an autocomplete-mode soft cursor", () => {
		const line = "hello \u001b[7mw\u001b[0morld";

		assert.equal(injectMarkerAtSoftCursor(line), `hello ${CURSOR_MARKER}world`);
	});

	void test("can infer the hardware cursor marker from a blank end-of-line cursor cell", () => {
		const line = "hello\u001b[7m \u001b[0m  ";

		assert.equal(injectMarkerAtSoftCursor(line), `hello${CURSOR_MARKER}  `);
	});

	void test("infers markers only inside editor boundaries", () => {
		const lines = [
			"────",
			"hello \u001b[7mw\u001b[0morld",
			"────",
			"\u001b[7m→ $code-ts\u001b[0m",
		];

		assert.deepEqual(renderCaretCursor(lines), [
			"────",
			`hello ${CURSOR_MARKER}world`,
			"────",
			"\u001b[7m→ $code-ts\u001b[0m",
		]);
	});

	void test("reasserts hardware cursor visibility from render after reload resets settings", () => {
		let sessionStart;
		let editorFactory;
		const fakePi = {
			on(event, handler) {
				if (event !== "session_start") {
					return;
				}
				sessionStart = handler;
			},
		};
		const fakeTui = createFakeTui();
		const baseFactory = () => ({
			render: () => [`hello ${CURSOR_MARKER}\u001b[7mw\u001b[0morld`],
		});
		const fakeUi = {
			getEditorComponent() {
				return baseFactory;
			},
			setEditorComponent(factory) {
				editorFactory = factory;
			},
		};

		piCaret(fakePi);
		sessionStart({ type: "session_start", reason: "reload" }, { hasUI: true, ui: fakeUi });
		const editor = editorFactory(fakeTui, {}, {});
		fakeTui.setShowHardwareCursor(false);

		editor.render(80);

		assert.equal(fakeTui.getShowHardwareCursor(), true);
	});
});

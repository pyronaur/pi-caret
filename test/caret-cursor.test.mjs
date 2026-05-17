import { CURSOR_MARKER } from "@earendil-works/pi-tui";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { stripSoftCursorAtMarker } from "../src/index.ts";

void describe("pi-caret", () => {
	void test("strips Pi's reverse-video cursor after the hardware cursor marker", () => {
		const line = `hello ${CURSOR_MARKER}\u001b[7mw\u001b[0morld`;

		assert.equal(stripSoftCursorAtMarker(line), `hello ${CURSOR_MARKER}world`);
	});

	void test("removes the synthetic blank cursor cell at end of line", () => {
		const line = `hello${CURSOR_MARKER}\u001b[7m \u001b[0m  `;

		assert.equal(stripSoftCursorAtMarker(line), `hello${CURSOR_MARKER}  `);
	});

	void test("leaves autocomplete-mode soft cursor lines unchanged when marker is absent", () => {
		const line = "hello \u001b[7mw\u001b[0morld";

		assert.equal(stripSoftCursorAtMarker(line), line);
	});
});

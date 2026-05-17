import {
	CustomEditor,
	type ExtensionAPI,
	type ExtensionUIContext,
} from "@earendil-works/pi-coding-agent";
import { CURSOR_MARKER, type TUI } from "@earendil-works/pi-tui";

const CARET_CURSOR_SHAPE = "\x1b[6 q";
const DEFAULT_CURSOR_SHAPE = "\x1b[0 q";
const ESC = String.fromCharCode(27);
const SOFT_CURSOR_SOURCE = `${ESC}\\[[0-9;]*7m([\\s\\S]?)${ESC}\\[[0-9;]*(?:0|27)m`;
const SOFT_CURSOR_PATTERN = new RegExp(`^${SOFT_CURSOR_SOURCE}`, "u");
const ANY_SOFT_CURSOR_PATTERN = new RegExp(SOFT_CURSOR_SOURCE, "u");
const ANSI_PATTERN = new RegExp(`${ESC}(?:[@-Z\\\\-_]|\\[[0-?]*[ -/]*[@-~])`, "gu");
const EDITOR_BORDER_PATTERN = /^[─━]+(?: [↑↓] \d+ more [─━]*)?$/u;
const patchedEditors = new WeakSet<EditorComponent>();
const patchedFactories = new WeakSet<EditorFactory>();
const patchedUis = new WeakSet<CaretEditorUI>();
const previousHardwareCursorStates = new Map<TUI, boolean>();

type EditorFactory = NonNullable<ReturnType<ExtensionUIContext["getEditorComponent"]>>;
type EditorComponent = ReturnType<EditorFactory>;
type CaretEditorUI = Pick<ExtensionUIContext, "getEditorComponent" | "setEditorComponent">;

function writeTerminalControl(sequence: string): void {
	if (!process.stdout.isTTY) {
		return;
	}
	process.stdout.write(sequence);
}

function enableCaretCursor(): void {
	writeTerminalControl(CARET_CURSOR_SHAPE);
}

function restoreDefaultCursor(): void {
	writeTerminalControl(DEFAULT_CURSOR_SHAPE);
}

function enableHardwareCursor(tui: TUI): void {
	if (!previousHardwareCursorStates.has(tui)) {
		previousHardwareCursorStates.set(tui, tui.getShowHardwareCursor());
	}
	tui.setShowHardwareCursor(true);
}

function restoreHardwareCursors(): void {
	for (const [tui, previousState] of previousHardwareCursorStates) {
		tui.setShowHardwareCursor(previousState);
	}
	previousHardwareCursorStates.clear();
}

function replacementForCursorChar(cursorChar: string, trailingText: string): string {
	if (cursorChar === " " && /^\s*$/u.test(trailingText)) {
		return "";
	}
	return cursorChar;
}

function stripAnsi(line: string): string {
	return line.replace(ANSI_PATTERN, "");
}

function isDefaultEditorBoundary(line: string): boolean {
	return EDITOR_BORDER_PATTERN.test(stripAnsi(line).trim());
}

function findDefaultEditorBoundaries(
	lines: readonly string[],
): { top: number; bottom: number } | null {
	const top = lines.findIndex((line) => isDefaultEditorBoundary(line));
	if (top === -1) {
		return null;
	}

	for (let index = top + 1; index < lines.length; index += 1) {
		if (isDefaultEditorBoundary(lines[index] ?? "")) {
			return { top, bottom: index };
		}
	}
	return null;
}

function defaultEditorFactory(): EditorFactory {
	return (tui, theme, keybindings) => new CustomEditor(tui, theme, keybindings);
}

function patchEditorRender<T extends EditorComponent>(
	editor: T,
	tui: TUI,
	getCaretEnabled: () => boolean,
): T {
	if (patchedEditors.has(editor)) {
		return editor;
	}

	const originalRender = editor.render.bind(editor);
	const render: EditorComponent["render"] = (width) => {
		if (!getCaretEnabled()) {
			return originalRender(width);
		}
		enableHardwareCursor(tui);
		enableCaretCursor();
		return renderCaretCursor(originalRender(width));
	};
	editor.render = render;
	patchedEditors.add(editor);
	return editor;
}

function wrapEditorFactory(factory: EditorFactory, getCaretEnabled: () => boolean): EditorFactory {
	if (patchedFactories.has(factory)) {
		return factory;
	}

	const wrappedFactory: EditorFactory = (tui, theme, keybindings) => {
		if (getCaretEnabled()) {
			enableHardwareCursor(tui);
		}
		return patchEditorRender(factory(tui, theme, keybindings), tui, getCaretEnabled);
	};
	patchedFactories.add(wrappedFactory);
	return wrappedFactory;
}

function installCaretEditor(ui: CaretEditorUI, getCaretEnabled: () => boolean): void {
	if (!patchedUis.has(ui)) {
		const originalSetEditorComponent = ui.setEditorComponent.bind(ui);
		ui.setEditorComponent = (factory) => {
			originalSetEditorComponent(factory ? wrapEditorFactory(factory, getCaretEnabled) : undefined);
		};
		patchedUis.add(ui);
	}

	const currentFactory = ui.getEditorComponent();
	ui.setEditorComponent(
		wrapEditorFactory(currentFactory ?? defaultEditorFactory(), getCaretEnabled),
	);
}

export function stripSoftCursorAtMarker(line: string): string {
	const markerIndex = line.indexOf(CURSOR_MARKER);
	if (markerIndex === -1) {
		return line;
	}

	const markerEnd = markerIndex + CURSOR_MARKER.length;
	const afterMarker = line.slice(markerEnd);
	const match = afterMarker.match(SOFT_CURSOR_PATTERN);
	if (!match) {
		return line;
	}

	const cursorChar = match[1] ?? "";
	const trailingText = afterMarker.slice(match[0].length);
	const replacement = replacementForCursorChar(cursorChar, trailingText);
	return line.slice(0, markerEnd) + replacement + trailingText;
}

export function injectMarkerAtSoftCursor(line: string): string {
	if (line.includes(CURSOR_MARKER)) {
		return stripSoftCursorAtMarker(line);
	}

	const match = line.match(ANY_SOFT_CURSOR_PATTERN);
	if (!match || match.index === undefined) {
		return line;
	}

	const cursorChar = match[1] ?? "";
	const trailingText = line.slice(match.index + match[0].length);
	const replacement = replacementForCursorChar(cursorChar, trailingText);
	return line.slice(0, match.index) + CURSOR_MARKER + replacement + trailingText;
}

export function renderCaretCursor(lines: string[]): string[] {
	const boundaries = findDefaultEditorBoundaries(lines);
	return lines.map((line, lineIndex) => {
		const markerResult = stripSoftCursorAtMarker(line);
		if (markerResult !== line) {
			return markerResult;
		}
		if (!boundaries || lineIndex <= boundaries.top || lineIndex >= boundaries.bottom) {
			return line;
		}
		return injectMarkerAtSoftCursor(line);
	});
}

export default function piCaret(pi: ExtensionAPI): void {
	let caretEnabled = false;
	const getCaretEnabled = () => caretEnabled;

	pi.on("session_start", (_event, ctx) => {
		if (!ctx.hasUI) {
			return;
		}

		caretEnabled = true;
		enableCaretCursor();
		installCaretEditor(ctx.ui, getCaretEnabled);
	});

	pi.on("session_shutdown", () => {
		caretEnabled = false;
		restoreHardwareCursors();
		restoreDefaultCursor();
	});
}

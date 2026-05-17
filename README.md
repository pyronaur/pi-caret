# pi-caret

Pi extension package that replaces Pi's reverse-video soft cursor with a terminal caret cursor.

It asks Pi to show the terminal hardware cursor, requests a bar/caret cursor shape from the terminal, and strips Pi's reverse-video soft cursor when the editor provides a hardware cursor marker.

## Install

```bash
pi install npm:pi-caret
```

## Behavior

- Uses a terminal caret cursor in Pi's main editor.
- Keeps the caret visible while autocomplete is open by inferring the marker from Pi's soft cursor inside the editor box.
- Reasserts hardware cursor visibility from editor render so `/reload` cannot leave the caret hidden after Pi reapplies settings.
- Preserves existing editor wrappers by wrapping the active editor factory.
- Leaves autocomplete dropdown rows unchanged.

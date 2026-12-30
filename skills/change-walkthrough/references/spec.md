# Spec format

`spec.json` holds the words and points to the code. The builder copies the code itself from git. Image and demo paths are relative to `spec.json`. Text can use `backticks` for code. Everything else is shown as plain text.

```json
{
  "title": "Delivery slots are now buttons",
  "steps": [
    {
      "name": "Pick a slot",
      "heading": "You can see every slot at once",
      "text": "Before, times were hidden in a dropdown. Now each one is a button.",
      "demo": {
        "type": "html",
        "before": "before.html",
        "after": "after.html",
        "mark": { "before": "select", "after": ".slots" },
        "play": [
          { "text": "Before: open the list, then pick a time.", "before": [{ "choose": "select", "value": "10" }] },
          { "text": "After: one click.", "after": [{ "click": "[data-id='10']" }] }
        ]
      },
      "changes": [
        {
          "file": "src/checkout/SlotPicker.tsx",
          "block": 3,
          "title": "The dropdown is now a set of buttons",
          "why": "A dropdown hides the times and prices until you open it.",
          "how": "The code goes through the slots and draws one button for each."
        }
      ],
      "problem": {
        "title": "You can book a slot that is already full",
        "text": "If your slot fills up while the page is open, Confirm still books it.",
        "fix": "In SlotPicker.tsx, put back the slot.full check in confirm().",
        "play": [{ "text": "Press Confirm. It books anyway.", "after": [{ "click": ".go" }] }]
      }
    }
  ],
  "fixes": [{ "title": "There are no tests", "fix": "Add tests for full slots." }],
  "related": ["src/checkout/api.ts"],
  "names": { "book": "Sends the booking to the server." }
}
```

## Top level

| Field | Needed | What it is |
| --- | --- | --- |
| `title` | yes | What is different now, in a few words |
| `note` | no | One small line under the title |
| `steps` | yes | 1 to 6 steps |
| `fixes` | no | Extra fixes that belong to no step. Problems are added for you |
| `related` | no | Unchanged files worth reading. Changed files are added for you |
| `names` | no | Functions or parts, each with a one-line meaning. They become clickable in the file browser |

## Step

`name` (one to three words), `heading` and `text` are needed. A step also needs a `demo`, `changes`, or both. `problem` is optional.

The user can commit each step by itself. That commit holds the blocks in `changes`, plus unexplained blocks in the same files. Two optional fields help:

- `also`: other blocks this step needs to work, such as a new file it uses: `[{ "file": "src/checkout/SlotButton.tsx", "block": 1 }]`
- `commit`: the suggested commit message. The heading is used if you leave it out. The user can edit it

## Demo

Screenshots:

```json
{ "type": "images", "before": "before.png", "after": "after.png",
  "mark": { "after": [36, 60, 28, 12] } }
```

`mark` draws a box around what changed: left, top, width and height, each as a percentage of the image. PNG, JPG, WebP and GIF work.

Live app, both versions running on this computer:

```json
{ "type": "live", "before": "http://localhost:3000/checkout", "after": "http://localhost:3001/checkout", "height": 700 }
```

Only `localhost` and `127.0.0.1` addresses work. `height` is optional. `mark` and `play` are not available. An app that refuses to be shown in a frame stays blank, so use screenshots for it.

Rebuilt copy, only when the user asks:

`type` is `html`. `before` and `after` are complete small HTML files with their own styles and script, and no outside files. They run in a sealed frame, so storage, cookies and network calls do not work. Use made-up data. Two steps can use the same files.

`mark` takes a CSS selector for each side. `play` is a list of captions, each with actions for `before`, `after` or both. Both demos reset before playing.

| Action | Does |
| --- | --- |
| `{ "click": "<selector>" }` | Clicks it |
| `{ "choose": "<selector>", "value": "x" }` | Picks an option in a dropdown |
| `{ "type": "<selector>", "value": "x" }` | Fills in a field |
| `{ "call": "name", "args": [1] }` | Calls a function you put on `window` in the demo. Use it for things a user cannot do, such as another shopper taking the last place |

## Change

`file` and `block` come from the `diff` command. `title` and `how` are needed. Leave `why` out if the reason is not known. For a long block, such as a new file, add `"lines": [8, 15]` to show only those line numbers of the new file. For removed lines, the numbers are those of the old file.

## Problem

`title`, `text` and `fix` are needed. `fix` is written for a coding agent: name the file and what to do. `play` works as in a rebuilt copy, and adds a "Watch it happen" button.

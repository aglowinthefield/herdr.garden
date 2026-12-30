---
name: Herdr garden
spacing:
  petSizeSmall: 32px
  petSizeMedium: 64px
  petSizeLarge: 128px
  petSizeExtraLarge: 256px
  petBlockPadding: 4px
---

# Herdr garden

Mods inherit the desktop app's layout colors and type. Theme packs set the terminal palette; Herdr derives the surrounding colors from it.

The right sidebar has three tabs: Desk, Topiary and Loops. Every tab has an icon. The open tab also shows its name, and the others show theirs in a tooltip. Each has a count of what waits for you there, muted on Desk and red on the others. Topiary and Loops show `!` when they can't be read. Give a card's title up to two lines and put the repository below it in muted text. Keep leading issue references in the tooltip so the title starts with the work. Under Ready, show cards without unfinished dependencies first and fold the rest by default. Each of Desk's items has its number where a card has its mark, since you answer by number. A muted icon at the end of the row says whether it is a decision (question mark) or something to do (empty box), and the tooltip names it. A heading marks each priority group (Now, Next, Whenever), and an empty group isn't shown. Their titles are never cut, since a deadline comes at the end. A healthy, new or switched-off loop gets a dim clock, and one waiting for your answer gets the ring a card has when it needs your judgement. One that is running gets the growing mark of a running card. A red mark on a loop always means it broke.

In Space tree, a row's main text is the work and its dim text is where the work lives. A space gets a heading only when it groups several agents. One row at a time has the selected fill.

The sidebar pet is a transparent sprite. Its source art supplies the color. Do not give it a separate background or draw controls around it. Keep its block in the sidebar so it does not take rows from the terminal.

Clicking the pet opens Herdr's native dialog frame. Match the built-in picker: search first, 32 px rows, a theme hover color for the keyboard highlight, and a text marker for the current pet. The size field shows the sprite height in layout pixels. The slider uses a logarithmic scale so each doubling covers the same distance. The field updates during a drag and the layout saves on release. The sprite keeps its aspect ratio and fits inside the sidebar block.

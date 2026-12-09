# ChillTogether interactive prototype

A clickable web version of the ChillTogether app for demos and Figma Make. It copies the app's
screens, design tokens (`mobile/src/frameworks-and-drivers/ui/theme/palette.json`), and mock
catalog, and fakes the server in memory: rooms, synced playback, queue, chat, and a friend who
joins. Nothing is sent over the network, and covers are generated gradients.

```bash
npm install
npm run dev
```

The panel next to the phone lists the demo flow and can toggle the network, make the next
message fail, add a friend to the room, or reset the demo. The seeded room code is `CHILL1`.

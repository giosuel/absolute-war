# Absolute War

An open-source, ad-free gate shooter for the browser and phones. It is only the gameplay those
"pick the left or right gate" ads show: your squad runs forward, you steer it through the better
gate, shoot the gates to improve them, and cancel out the enemy hordes. There is no base building,
no shop, no currencies, no timers and no tracking. You open it and play.

> **Status:** first playable version: a 60-level campaign over six maps with a boss at the end
> of every level, and an endless mode that unlocks after level 10. Everything is drawn in code.

## Play locally

You need Node.js 22 or newer.

```sh
npm install
npm run dev
```

Then open http://127.0.0.1:21300. To try it on your phone, pass your computer's LAN address
(never a bare `--host`, which listens on every interface):

```sh
npm run dev -- --host 192.168.1.20
```

Steer by dragging, or with the arrow keys or A/D.

## Build

```sh
npm run build
```

The static site ends up in `dist/`.

## How it's built

- [three.js](https://threejs.org) with Vite and TypeScript. No game engine.
- Every crowd is one instanced mesh, and walking and bullet flight run in the vertex shader, so
  thousands of units cost the CPU almost nothing per frame. The game counts units as numbers and
  draws a representative crowd.
- All models are made in code, so there are no asset licences to worry about.

## License

[MIT](LICENSE)

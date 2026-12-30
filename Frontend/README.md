# I Packed My Bag — Frontend (Telegram Mini App + Web)

React + TypeScript + Vite + Tailwind CSS frontend for **I Packed My Bag**. Works seamlessly both as a **Telegram Mini App** and as a **standalone web app**.

## Color Palette
- Background (`obsidian`): `#111111`
- Surface (`surface`): `#252525`
- Primary Accent (`lime`): `#C6F432`
- Secondary Accent (`violet`): `#8B5CF6`
- Primary Text (`ink`): `#E5E7EB`

## Local Development
```bash
npm install
npm run dev
```
Open `http://localhost:5173`.

## Production Build
```bash
npm run build
npm run preview
```

## Connecting to the Backend API
Copy `.env.example` to `.env` and set `VITE_API_URL` once backend REST endpoints are merged. When `VITE_API_URL` is empty, the app runs a complete built-in local game engine (with smart bot rivals, live 15s countdown timers, validation, eliminations, and localStorage leaderboard).

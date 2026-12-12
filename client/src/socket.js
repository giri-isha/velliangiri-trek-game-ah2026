import { io } from 'socket.io-client';
export const socket = io(); // same origin; Vite proxies it in dev
if (import.meta.env.DEV) window.socket = socket; // lets a dev-server test script drive the game

import { io } from 'socket.io-client';
export const socket = io(); // same origin; Vite proxies it in dev
